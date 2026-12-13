import type { ConfigContext, ExpoConfig } from 'expo/config';

// Keep in sync with src/config/app.ts → APP_NAME (renaming is one edit in each).
const APP_NAME = 'Paisa Book';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: APP_NAME,
  slug: 'paisa-book',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'paisabook',
  userInterfaceStyle: 'automatic',
  ios: {
    icon: './assets/images/icon.png',
    bundleIdentifier: 'in.chandan.paisabook',
    supportsTablet: false,
    infoPlist: {
      NSFaceIDUsageDescription: 'Paisa Book uses Face ID to keep your money data private.',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'in.chandan.paisabook',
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
    ['expo-splash-screen', { backgroundColor: '#3B0F80', image: './assets/images/splash-icon.png', imageWidth: 160 }],
    'expo-sqlite',
    'expo-secure-store',
    ['expo-local-authentication', { faceIDPermission: 'Paisa Book uses Face ID to keep your money data private.' }],
    'expo-notifications',
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
});
