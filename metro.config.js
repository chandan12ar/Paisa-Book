const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql');
// The Cloudflare Worker in ./relay is a separate package; keep it out of the app bundle.
// (Anchored to the project root so src/relay, the app-side client, is still bundled.)
const relayDir = path.join(__dirname, 'relay').replace(/[\\/]/g, '[\\\\/]');
config.resolver.blockList = [new RegExp('^' + relayDir + '[\\\\/].*')];

module.exports = config;
