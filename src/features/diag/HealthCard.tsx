/**
 * Health check card at the top of the web app's Dashboard (temporary, see
 * docs/specs/2026-12-14-iphone-taps.md). It shows what the probe measured on this phone, so a screenshot
 * tells us why taps are ignored. It needs no tap to appear and changes nothing in the app.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { RUNNING_LABEL } from '../../net/app-update';
import { Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { probeSnapshot, type ProbeSnapshot } from './probe';

function short(path: string | null): string {
  if (path == null) return '…';
  return path === '/' ? 'dash' : path.replace(/^\//, '');
}

export function HealthCard() {
  const t = useTheme();
  const [snap, setSnap] = useState<ProbeSnapshot | null>(() => probeSnapshot());
  useEffect(() => {
    const h = setInterval(() => setSnap(probeSnapshot()), 1000);
    return () => clearInterval(h);
  }, []);
  if (!snap) return null;
  const v = snap.viewport;
  const line = (s: string, key: string) => (
    <Text key={key} variant="caption" tone="secondary" selectable style={{ fontVariant: ['tabular-nums'] }}>
      {s}
    </Text>
  );
  return (
    <View
      testID="health-check"
      style={{
        borderRadius: t.radius.r3,
        borderWidth: 1,
        borderColor: t.colors.gold,
        backgroundColor: t.colors.surface,
        padding: t.spacing.s3,
        gap: 2,
      }}
    >
      <Text variant="footnote" style={{ fontWeight: '700' }}>
        Health check · {RUNNING_LABEL}
      </Text>
      {line(`iOS ${String(v.ios)} · home screen ${v.standalone ? 'yes' : 'no'} · isolated ${String(v.isolated)}`, 'a')}
      {line(
        `screen ${String(v.screenH)} · inner ${String(v.innerH)} · visual ${String(v.visualH)}/${String(v.visualTop)} · page ${String(v.pageH)} · app-h ${String(v.appH)}`,
        'b',
      )}
      {line(`safe top ${String(v.safeTop)} · bottom ${String(v.safeBottom)} · scrollY ${String(v.scrollY)}`, 'c')}
      {line(
        `blocking db calls ${snap.syncDbCalls} · longest freeze ${snap.longestFreezeMs} ms · over 1 s ${snap.freezesOver1s} · over 5 s ${snap.freezesOver5s}`,
        'd',
      )}
      {snap.taps.length === 0
        ? line('taps: none yet', 'e')
        : snap.taps.map((tap, i) =>
            line(
              `tap ${tap.at}s (${tap.x},${tap.y}) ${tap.target} · late ${tap.lateMs} ms · click ${tap.clicked ? 'yes' : 'no'} · ${short(tap.pathBefore)}→${short(tap.pathAfter)}`,
              `t${i}`,
            ),
          )}
      {snap.errors.map((e, i) => line(`error: ${e}`, `x${i}`))}
    </View>
  );
}
