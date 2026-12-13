module.exports = {
  projects: [
    {
      displayName: 'core',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/tests/core/**/*.test.ts', '<rootDir>/tests/relay-app/**/*.test.ts', '<rootDir>/tests/e2e/**/*.test.ts'],
      transform: { '^.+\\.[jt]sx?$': ['babel-jest', { configFile: './babel.config.js' }] },
      transformIgnorePatterns: ['node_modules/(?!(@noble)/)'],
    },
    {
      displayName: 'ui',
      preset: 'jest-expo/ios',
      testMatch: ['<rootDir>/tests/ui/**/*.test.tsx'],
      transformIgnorePatterns: [
        'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|@noble/.*|zustand|drizzle-orm)',
      ],
    },
  ],
  collectCoverageFrom: ['src/core/**/*.ts', 'src/security/fieldcrypt.ts', 'src/security/base64.ts', 'src/relay/crypto.ts'],
  coverageThreshold: { 'src/core/': { lines: 90 } },
};
