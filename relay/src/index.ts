/**
 * Paisa Book Relay (CLAUDE.md §8.2). Receives bank SMS from the owner's iPhone Shortcut, encrypts each one to the
 * paired phone's public key, keeps only ciphertext for at most 7 days, and deletes it once the app acks.
 * Never logs bodies, tokens or headers. Errors are generic.
 */
import { importDevicePublicKey, randomToken, safeEqual, seal, sha256Hex } from './crypto';
import { ulid } from './ulid';

export interface Env {
  DB: D1Database;
  PAIRING_SECRET: string;
  /** Web app origins allowed to call pair / pull / ack from a browser (comma-separated, https only). */
  APP_ORIGINS?: string;
}

export const LIMITS = {
  /** Room for a full SMS plus the Quick tag answers (UTF-8, e.g. Hindi text); each field keeps its own cap. */
  maxBodyBytes: 8192,
  maxTextChars: 1000,
  maxSenderChars: 64,
  maxCategoryChars: 40,
  maxForWhomChars: 16,
  maxNoteChars: 200,
  perMinute: 30,
  perDay: 500,
  /** Pairing attempts per hour (right or wrong secret), so the pairing secret can't be guessed by brute force. */
  pairPerHour: 10,
  ttlMs: 7 * 24 * 60 * 60 * 1000,
  pullMax: 100,
  ackMax: 200,
} as const;

/** Second line of defence: the Shortcut drops these first, so OTPs normally never leave the phone. */
export const SENSITIVE_RE = /\b(otp|one[\s-]?time\s*password|verification\s*code|do not share|cvv|pin)\b/i;

const BASE_HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json' },
  });
}
const empty = (status: number) => new Response(null, { status, headers: BASE_HEADERS });
const err = (code: 'bad_request' | 'unauthorized' | 'rate_limited' | 'not_found' | 'conflict', status: number) =>
  json({ error: code }, status);

async function readJson(req: Request): Promise<unknown | null> {
  const len = Number(req.headers.get('Content-Length') ?? '0');
  if (len > LIMITS.maxBodyBytes) return null;
  const buf = await req.arrayBuffer();
  if (buf.byteLength > LIMITS.maxBodyBytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    return null;
  }
}

function bearer(req: Request): string {
  const h = req.headers.get('Authorization') ?? '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

interface DeviceRow {
  pubkey: string;
  ingest_token_hash: string;
  pull_token_hash: string;
}

async function device(env: Env): Promise<DeviceRow | null> {
  return env.DB.prepare('SELECT pubkey, ingest_token_hash, pull_token_hash FROM device WHERE id = ?')
    .bind('me')
    .first<DeviceRow>();
}

/** Same work on every path (hash always computed) so timing doesn't reveal whether a device exists. */
async function authorised(req: Request, env: Env, which: 'ingest' | 'pull'): Promise<DeviceRow | null> {
  const token = bearer(req);
  const hash = await sha256Hex(token);
  const dev = await device(env);
  const expected = dev ? (which === 'ingest' ? dev.ingest_token_hash : dev.pull_token_hash) : '0'.repeat(64);
  const ok = await safeEqual(hash, expected);
  return ok && dev && token.length >= 20 ? dev : null;
}

async function hit(env: Env, bucket: string, until: number, now: number): Promise<number> {
  const row = await env.DB.prepare(
    `INSERT INTO rate (bucket, n, until) VALUES (?1, 1, ?2)
     ON CONFLICT(bucket) DO UPDATE SET n = CASE WHEN rate.until < ?3 THEN 1 ELSE rate.n + 1 END,
                                      until = CASE WHEN rate.until < ?3 THEN ?2 ELSE rate.until END
     RETURNING n`,
  )
    .bind(bucket, until, now)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

async function rateLimited(env: Env, now: number): Promise<boolean> {
  const minute = Math.floor(now / 60_000);
  const day = Math.floor(now / 86_400_000);
  const m = await hit(env, `ingest:min:${minute}`, (minute + 1) * 60_000, now);
  const d = await hit(env, `ingest:day:${day}`, (day + 1) * 86_400_000, now);
  return m > LIMITS.perMinute || d > LIMITS.perDay;
}

export async function cleanup(env: Env, now = Date.now()): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM msg WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM rate WHERE until < ?').bind(now),
  ]);
}

async function pair(req: Request, env: Env): Promise<Response> {
  const now = Date.now();
  const hour = Math.floor(now / 3_600_000);
  if ((await hit(env, `pair:hour:${hour}`, (hour + 1) * 3_600_000, now)) > LIMITS.pairPerHour)
    return err('rate_limited', 429);
  const secret = req.headers.get('X-Pairing-Secret') ?? '';
  const okSecret =
    env.PAIRING_SECRET && env.PAIRING_SECRET.length >= 16 ? await safeEqual(secret, env.PAIRING_SECRET) : false;
  if (!okSecret) return err('unauthorized', 401);
  const body = (await readJson(req)) as { pubkey?: unknown; pullTokenHash?: unknown } | null;
  if (!body || typeof body.pubkey !== 'string' || typeof body.pullTokenHash !== 'string')
    return err('bad_request', 400);
  if (!/^[0-9a-f]{64}$/.test(body.pullTokenHash)) return err('bad_request', 400);
  try {
    await importDevicePublicKey(body.pubkey);
  } catch {
    return err('bad_request', 400);
  }
  // Pairing again (new phone, app reinstalled) needs the same secret plus an explicit X-Replace-Device: 1.
  // The old key's ciphertext can't be read by the new key, so it goes too, and the old tokens stop working.
  const replace = req.headers.get('X-Replace-Device') === '1';
  if (!replace && (await device(env))) return err('conflict', 409);
  const ingestToken = randomToken(32);
  const insert = env.DB.prepare(
    'INSERT INTO device (id, pubkey, ingest_token_hash, pull_token_hash, paired_at) VALUES (?, ?, ?, ?, ?)',
  ).bind('me', body.pubkey, await sha256Hex(ingestToken), body.pullTokenHash, Date.now());
  if (replace) {
    await env.DB.batch([env.DB.prepare('DELETE FROM msg'), env.DB.prepare('DELETE FROM device'), insert]);
  } else {
    await insert.run();
  }
  return json({ ingestToken });
}

function optionalText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

async function ingest(req: Request, env: Env): Promise<Response> {
  const dev = await authorised(req, env, 'ingest');
  if (!dev) return err('unauthorized', 401);
  const now = Date.now();
  if (await rateLimited(env, now)) return err('rate_limited', 429);
  const body = (await readJson(req)) as {
    text?: unknown;
    sender?: unknown;
    ts?: unknown;
    category?: unknown;
    forWhom?: unknown;
    note?: unknown;
  } | null;
  if (!body || typeof body.text !== 'string') return err('bad_request', 400);
  const text = body.text.trim();
  if (text.length < 1 || text.length > LIMITS.maxTextChars) return err('bad_request', 400);
  const sender = typeof body.sender === 'string' ? body.sender.slice(0, LIMITS.maxSenderChars) : null;
  const ts = typeof body.ts === 'string' ? body.ts.slice(0, 40) : null;
  if (SENSITIVE_RE.test(text)) return empty(204); // dropped, same response so nothing leaks
  // Optional Quick tag answers from the Shortcut. Sealed with the text, and only when sent, so a message
  // without them looks exactly like it always did (older apps ignore unknown fields).
  const tags: Record<string, string> = {};
  for (const [key, max] of [
    ['category', LIMITS.maxCategoryChars],
    ['forWhom', LIMITS.maxForWhomChars],
    ['note', LIMITS.maxNoteChars],
  ] as const) {
    const v = optionalText(body[key], max);
    if (v) tags[key] = v;
  }
  // Someone may type a PIN or OTP into the note box: never keep a note that looks like one.
  if (tags.note && typeof body.note === 'string' && SENSITIVE_RE.test(body.note)) delete tags.note;
  const id = ulid(now);
  const sealed = await seal(
    await importDevicePublicKey(dev.pubkey),
    id,
    JSON.stringify({ v: 1, text, sender, ts, receivedAt: new Date(now).toISOString(), ...tags }),
  );
  await env.DB.prepare('INSERT INTO msg (id, eph, iv, ct, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, sealed.eph, sealed.iv, sealed.ct, now, now + LIMITS.ttlMs)
    .run();
  return empty(204);
}

async function pull(req: Request, env: Env, url: URL): Promise<Response> {
  if (!(await authorised(req, env, 'pull'))) return err('unauthorized', 401);
  const after = url.searchParams.get('after') ?? '';
  if (after && !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(after)) return err('bad_request', 400);
  const limit = Math.min(
    Math.max(Number(url.searchParams.get('limit') ?? LIMITS.pullMax) || LIMITS.pullMax, 1),
    LIMITS.pullMax,
  );
  const { results } = await env.DB.prepare(
    'SELECT id, eph, iv, ct, created_at FROM msg WHERE id > ? ORDER BY id LIMIT ?',
  )
    .bind(after, limit)
    .all<{ id: string; eph: string; iv: string; ct: string; created_at: number }>();
  return json({ items: results.map((r) => ({ id: r.id, eph: r.eph, iv: r.iv, ct: r.ct, createdAt: r.created_at })) });
}

async function ack(req: Request, env: Env): Promise<Response> {
  if (!(await authorised(req, env, 'pull'))) return err('unauthorized', 401);
  const body = (await readJson(req)) as { ids?: unknown } | null;
  const ids = body?.ids;
  if (
    !Array.isArray(ids) ||
    ids.length > LIMITS.ackMax ||
    !ids.every((i) => typeof i === 'string' && /^[0-9A-Z]{26}$/.test(i))
  ) {
    return err('bad_request', 400);
  }
  if (ids.length === 0) return json({ deleted: 0 });
  const res = await env.DB.prepare(`DELETE FROM msg WHERE id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .run();
  return json({ deleted: res.meta.changes ?? 0 });
}

/**
 * CORS for the web app (Paisa Book on Cloudflare Pages). Only the listed origins, and their preview
 * subdomains (e.g. abc123.paisa-book.pages.dev), get CORS headers. The Shortcut sends no Origin and is
 * unaffected. Tokens still guard every call: CORS only lets that one site's pages read the answers.
 */
export function allowedOrigin(origin: string | null, list: string | undefined): string | null {
  if (!origin || !list) return null;
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    return null;
  }
  if (o.protocol !== 'https:' || o.origin !== origin) return null;
  for (const raw of list.split(',')) {
    const entry = raw.trim();
    if (!entry) continue;
    let a: URL;
    try {
      a = new URL(entry);
    } catch {
      continue;
    }
    if (a.protocol !== 'https:') continue;
    if (o.origin === a.origin) return origin;
    if (a.hostname.endsWith('.pages.dev') && o.hostname.endsWith('.' + a.hostname)) return origin;
  }
  return null;
}

const CORS_ALLOW_HEADERS = 'Authorization, Content-Type, X-Pairing-Secret, X-Replace-Device';

function withCors(res: Response, origin: string | null): Response {
  if (!origin) return res;
  const out = new Response(res.body, res);
  out.headers.set('Access-Control-Allow-Origin', origin);
  out.headers.append('Vary', 'Origin');
  return out;
}

function isSecureUrl(url: URL): boolean {
  return url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1';
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (!isSecureUrl(url)) return err('bad_request', 400);
    const origin = allowedOrigin(req.headers.get('Origin'), env.APP_ORIGINS);
    if (req.method === 'OPTIONS') {
      if (!origin) return empty(403);
      return new Response(null, {
        status: 204,
        headers: {
          ...BASE_HEADERS,
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST',
          'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
          'Access-Control-Max-Age': '600',
          Vary: 'Origin',
        },
      });
    }
    return withCors(await route(req, env, ctx, url), origin);
  },

  async scheduled(_c: ScheduledController, env: Env): Promise<void> {
    await cleanup(env);
  },
} satisfies ExportedHandler<Env>;

async function route(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  try {
    ctx.waitUntil(cleanup(env).catch(() => undefined));
    const key = `${req.method} ${url.pathname}`;
    switch (key) {
      case 'GET /v1/health':
        return json({ ok: true });
      case 'POST /v1/pair':
        return await pair(req, env);
      case 'POST /v1/ingest':
        return await ingest(req, env);
      case 'GET /v1/pull':
        return await pull(req, env, url);
      case 'POST /v1/ack':
        return await ack(req, env);
      default:
        return err('not_found', 404);
    }
  } catch {
    return json({ error: 'server_error' }, 500);
  }
}
