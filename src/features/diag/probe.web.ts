/**
 * Health check readings for the web app on the iPhone (docs/specs/2026-12-14-iphone-taps.md).
 *
 * After b6f81ca the home-screen app still ignored taps on the tab bar and on the Dashboard's lower tiles, but
 * every flow passed in a desktop browser at iPhone size. This probe measures, on the phone itself, the three
 * things that could explain it, and changes nothing about how the app behaves:
 *  1. Do taps reach the page, on which element, and how late does the app get to handle them?
 *  2. Is the main thread frozen (by synchronous database calls or anything else), and for how long?
 *  3. Is the page the size iOS reports, or larger (the full-height fix from bce2d75)?
 * Everything stays in memory on the phone and is only drawn on the Dashboard's Health check card.
 */

export interface TapRecord {
  /** Seconds since the app started. */
  at: number;
  x: number;
  y: number;
  /** testID or label of the element under the finger (or its tag). */
  target: string;
  /** How long after the touch the app's code got to see it, in ms. */
  lateMs: number;
  /** Did a click follow the touch (the browser's own tap)? */
  clicked: boolean;
  /** Path before the tap and 1.5 s after it. */
  pathBefore: string;
  pathAfter: string | null;
}

export interface ProbeSnapshot {
  startedAt: number;
  syncDbCalls: number;
  longestFreezeMs: number;
  freezesOver1s: number;
  freezesOver5s: number;
  taps: TapRecord[];
  errors: string[];
  viewport: Record<string, string | number | boolean>;
}

const MAX_TAPS = 4;
const MAX_ERRORS = 4;
const BEAT_MS = 100;

const state: ProbeSnapshot = {
  startedAt: Date.now(),
  syncDbCalls: 0,
  longestFreezeMs: 0,
  freezesOver1s: 0,
  freezesOver5s: 0,
  taps: [],
  errors: [],
  viewport: {},
};

let installed = false;

function labelOf(el: Element | null): string {
  for (let e: Element | null = el, i = 0; e && i < 8; e = e.parentElement, i++) {
    const id = e.getAttribute('data-testid');
    if (id) return id;
    const aria = e.getAttribute('aria-label');
    if (aria) return `"${aria.slice(0, 24)}"`;
  }
  return el ? el.tagName.toLowerCase() : 'nothing';
}

function readInset(side: 'top' | 'bottom'): number {
  const probe = document.createElement('div');
  probe.style.cssText = `position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-${side}:env(safe-area-inset-${side})`;
  document.body.appendChild(probe);
  const v = parseFloat(getComputedStyle(probe)[side === 'top' ? 'paddingTop' : 'paddingBottom']) || 0;
  probe.remove();
  return Math.round(v);
}

function readViewport(): Record<string, string | number | boolean> {
  const vv = window.visualViewport;
  const ua = navigator.userAgent.match(/OS (\d+)_(\d+)/);
  return {
    ios: ua ? `${ua[1]}.${ua[2]}` : 'no',
    standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    innerH: window.innerHeight,
    innerW: window.innerWidth,
    screenH: window.screen?.height ?? 0,
    visualH: vv ? Math.round(vv.height) : -1,
    visualTop: vv ? Math.round(vv.offsetTop) : -1,
    pageH: Math.round(document.documentElement.getBoundingClientRect().height),
    appH: document.documentElement.style.getPropertyValue('--app-h') || 'unset',
    scrollY: Math.round(window.scrollY),
    safeTop: readInset('top'),
    safeBottom: readInset('bottom'),
    isolated: typeof crossOriginIsolated === 'boolean' ? crossOriginIsolated : 'n/a',
  };
}

function pushError(msg: string): void {
  state.errors = [msg.slice(0, 90), ...state.errors].slice(0, MAX_ERRORS);
}

/** Starts listening. Safe to call more than once; does nothing outside a browser. */
export function installProbe(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  installed = true;

  // 1. Synchronous database calls: expo-sqlite makes one 1 MB SharedArrayBuffer per synchronous call.
  try {
    const Real = window.SharedArrayBuffer;
    if (typeof Real === 'function') {
      window.SharedArrayBuffer = new Proxy(Real, {
        construct(target, args: [number]) {
          if (args[0] >= 1024 * 1024) state.syncDbCalls += 1;
          return new target(...args);
        },
      });
    }
  } catch {
    // Counting is a nice-to-have; the app works without it.
  }

  // 2. Freezes: a heartbeat every 100 ms; a late beat means the main thread was busy for that long.
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const gap = now - last - BEAT_MS;
    last = now;
    if (document.visibilityState !== 'visible' || gap < 250) return;
    state.longestFreezeMs = Math.max(state.longestFreezeMs, Math.round(gap));
    if (gap >= 1000) state.freezesOver1s += 1;
    if (gap >= 5000) state.freezesOver5s += 1;
  }, BEAT_MS);
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
  });

  // 3. Taps: where they land, how late the app sees them, and whether anything followed.
  let pending: TapRecord | null = null;
  window.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      if (!t) return;
      const rec: TapRecord = {
        at: Math.round((Date.now() - state.startedAt) / 100) / 10,
        x: Math.round(t.clientX),
        y: Math.round(t.clientY),
        target: labelOf(document.elementFromPoint(t.clientX, t.clientY) ?? (e.target as Element | null)),
        lateMs: Math.max(0, Math.round(performance.now() - e.timeStamp)),
        clicked: false,
        pathBefore: location.pathname,
        pathAfter: null,
      };
      pending = rec;
      state.taps = [rec, ...state.taps].slice(0, MAX_TAPS);
      setTimeout(() => {
        rec.pathAfter = location.pathname;
      }, 1500);
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    'click',
    () => {
      if (pending) pending.clicked = true;
      pending = null;
    },
    { capture: true, passive: true },
  );

  window.addEventListener('error', (e) => pushError(e.message || 'error'));
  window.addEventListener('unhandledrejection', (e) => pushError(`promise: ${String(e.reason)}`));

  const measure = () => {
    try {
      state.viewport = readViewport();
    } catch {
      // ignore
    }
  };
  measure();
  window.addEventListener('resize', measure);
  setTimeout(measure, 1500);
}

export function probeSnapshot(): ProbeSnapshot {
  if (installed) {
    try {
      state.viewport = readViewport();
    } catch {
      // ignore
    }
  }
  return { ...state, taps: state.taps.map((t) => ({ ...t })), errors: [...state.errors] };
}

export const PROBE_AVAILABLE = true;
