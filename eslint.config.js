// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

const NO_NETWORK = {
  'no-restricted-globals': [
    'error',
    { name: 'fetch', message: 'Network calls are only allowed in src/relay/ and src/net/ (CLAUDE.md §13).' },
    { name: 'XMLHttpRequest', message: 'Network calls are only allowed in src/relay/ and src/net/.' },
    { name: 'WebSocket', message: 'Network calls are only allowed in src/relay/ and src/net/.' },
  ],
  'no-restricted-imports': [
    'error',
    { paths: [{ name: 'axios', message: 'No HTTP clients. Use fetch inside src/relay/ or src/net/ only.' }] },
  ],
};

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'relay/*', 'src/data/migrations/*', 'coverage/*'] },
  {
    files: ['scripts/**/*.js'],
    languageOptions: { globals: { __dirname: 'readonly', require: 'readonly', process: 'readonly', module: 'readonly', console: 'readonly' } },
  },
  { files: ['src/**/*.{ts,tsx}'], rules: NO_NETWORK },
  { files: ['src/relay/**', 'src/net/**'], rules: { 'no-restricted-globals': 'off' } },
  {
    files: ['src/core/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['react', 'react-native', 'expo*', 'expo-*', '@expo/*'], message: 'src/core is pure TypeScript (CLAUDE.md §4).' }] },
      ],
    },
  },
]);
