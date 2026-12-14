/** The Health check probe only runs in the web app (probe.web.ts); the phone app has nothing to measure. */
import type { ProbeSnapshot } from './probe.web';

export type { ProbeSnapshot, TapRecord } from './probe.web';

export function installProbe(): void {}

export function probeSnapshot(): ProbeSnapshot | null {
  return null;
}

export const PROBE_AVAILABLE = false;
