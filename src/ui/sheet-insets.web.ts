import { useEffect, useState } from 'react';

/**
 * Home-screen web app: a react-native Modal is drawn outside the app's root element, so it does not get the
 * root's status-bar padding (public/index.html) and its top row would sit under the clock, battery and Wi-Fi,
 * where it cannot be tapped. Full-screen sheets add this much at the top instead.
 */
function readEnvTop(): number {
  if (typeof document === 'undefined') return 0;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top)';
  document.body.appendChild(probe);
  const value = parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return Math.min(Math.max(value, 0), 80);
}

export function useSheetTopInset(): number {
  const [top, setTop] = useState(readEnvTop);
  useEffect(() => {
    const update = () => setTop(readEnvTop());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return top;
}
