#!/usr/bin/env node
/**
 * Builds the Paisa Book web app into dist/ (for Cloudflare Pages) and stamps it with a build id, so phones
 * running an older build reload into this one the next time the app opens (src/net/app-update.ts).
 *
 *   npm run build:web            build into dist/
 *   npm run deploy:web           build, then upload dist/ to a Cloudflare Pages project "paisa-book" (optional)
 *
 * Vercel (vercel.json) and Cloudflare Pages (public/_headers, public/_redirects) both run `npm run build:web`
 * and serve dist/.
 */
import { execSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

function gitSha() {
  const fromHost = process.env.VERCEL_GIT_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA;
  if (fromHost) return fromHost;
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

const sha = gitSha().slice(0, 7);
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13); // e.g. 20261213T1545
const build = sha ? `${sha}-${stamp}` : `local-${stamp}`;
const day = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(
  new Date(),
);
const label = sha ? `the ${day} build (${sha})` : `the ${day} build`;

const env = {
  ...process.env,
  CI: '1',
  EXPO_NO_TELEMETRY: '1',
  EXPO_OFFLINE: '1',
  EXPO_PUBLIC_BUILD_ID: build,
  EXPO_PUBLIC_BUILD_LABEL: label,
};
const res = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist', '--clear'], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
if (res.status !== 0) process.exit(res.status ?? 1);

writeFileSync('dist/version.json', JSON.stringify({ build, label }) + '\n');
console.log(`\nWeb build ready in dist/ (${label}).`);
