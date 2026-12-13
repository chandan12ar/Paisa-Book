/** Web app build ids (see src/net/app-update.ts): pure checks on /version.json. */
export interface VersionInfo {
  build: string;
  label: string;
}

export function parseVersion(body: unknown): VersionInfo | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.build !== 'string' || !b.build || b.build.length > 80) return null;
  const label = typeof b.label === 'string' && b.label.length <= 80 ? b.label : b.build;
  return { build: b.build, label };
}

/** A newer build is live when the server's id differs from ours (never in a dev build). */
export function isNewer(running: string, live: VersionInfo | null): boolean {
  return running !== 'dev' && live != null && live.build !== running;
}
