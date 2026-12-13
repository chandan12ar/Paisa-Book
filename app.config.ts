import type { ConfigContext, ExpoConfig } from 'expo/config';

// Keep in sync with src/config/app.ts → APP_NAME (renaming is one edit in each).
const APP_NAME = 'Kharcha';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: APP_NAME,
  slug: 'kharcha',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'kharcha',
  userInterfaceStyle: 'automatic',
  ios: {
    icon: './assets/expo.icon',
    bundleIdentifier: 'in.chandan.kharcha',
    supportsTablet: false,
    infoPlist: {
      NSFaceIDUsageDescription: 'Kharcha uses Face ID to keep your money data private.',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'in.chandan.kharcha',
    adaptiveIcon: {
      backgroundColor: '#000000',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { backgroundColor: '#000000', image: './assets/images/splash-icon.png', imageWidth: 76 }],
    'expo-sqlite',
    'expo-secure-store',
    ['expo-local-authentication', { faceIDPermission: 'Kharcha uses Face ID to keep your money data private.' }],
    'expo-notifications',
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
});
