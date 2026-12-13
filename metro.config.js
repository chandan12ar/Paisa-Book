const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql');
// Web build: expo-sqlite runs SQLite as WebAssembly (wa-sqlite).
config.resolver.assetExts.push('wasm');
// The Cloudflare Worker in ./relay is a separate package; keep it out of the app bundle.
// (Anchored to the project root so src/relay, the app-side client, is still bundled.)
const relayDir = path.join(__dirname, 'relay').replace(/[\\/]/g, '[\\\\/]');
config.resolver.blockList = [new RegExp('^' + relayDir + '[\\\\/].*')];

// `expo start --web`: the web database needs cross-origin isolation (Cloudflare Pages sets the same headers
// from public/_headers).
config.server = config.server || {};
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

module.exports = config;
