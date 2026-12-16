import { useEffect, useState, type ReactNode } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

/**
 * Home-screen web app on the iPhone. The page itself keeps clear of the status bar and notch (padding on #root
 * from env(safe-area-inset-top/left/right), see public/index.html), so screens get a top inset of 0 and never add
 * a second gap. The bottom inset (home indicator) is handed to the screens instead, so the tab bar and the Add
 * bar reach the bottom edge and pad their own content. The library's web measurement is unreliable here
 * (often 0 in standalone mode), so we read env() ourselves.
 */
function readEnvBottom(): number {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const value = parseFloat(window.getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return Math.min(Math.max(value, 0), 60);
}

/**
 * Home-screen app with the translucent status bar: iOS (seen on 18.7, 844-point screen) gives the page only
 * screen height minus the status bar (797 of 844). The rest is a band below the page, painted in the page's
 * background, and the home indicator sits in that band. So the home-indicator gap is already there and the tab
 * bar must not add it again. We do not stretch the page into the band: content there may not take taps
 * (docs/specs/2026-12-14-iphone-taps.md).
 */
export function bottomBand(): number {
  const standalone =
    (navigator as { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true;
  if (!standalone || !window.screen) return 0;
  const portrait = window.innerHeight >= window.innerWidth;
  const full = portrait
    ? Math.max(window.screen.height, window.screen.width)
    : Math.min(window.screen.height, window.screen.width);
  const band = full - window.innerHeight;
  return band > 0 && band < 120 ? band : 0;
}

function readBottomInset(): number {
  if (typeof document === 'undefined') return 0;
  return Math.max(readEnvBottom() - bottomBand(), 0);
}

export function WebSafeArea({ children }: { children: ReactNode }) {
  const [bottom, setBottom] = useState(readBottomInset);
  useEffect(() => {
    const update = () => setBottom(readBottomInset());
    // iOS can settle the insets a moment after start and after rotating.
    const timer = setTimeout(update, 400);
    window.addEventListener('resize', update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', update);
    };
  }, []);
  return (
    <SafeAreaInsetsContext.Provider value={{ top: 0, bottom, left: 0, right: 0 }}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}
