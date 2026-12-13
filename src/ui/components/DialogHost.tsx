/**
 * Draws the in-app dialogs that Alert.alert / Alert.prompt open on the web app (see install-web-dialogs.ts).
 * One dialog at a time, centred over a dimmed screen; Enter presses the main button, Escape cancels.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';

import { mainButton, useDialogStore, type DialogButton, type DialogRequest } from '../../state/dialog-store';
import { useTheme } from '../theme';
import { Text } from './Text';

const INPUT_MODE = { text: 'text', decimal: 'decimal', numeric: 'numeric', email: 'email', secure: 'text' } as const;

export function DialogHost() {
  const top = useDialogStore((s) => s.queue[0]);
  if (Platform.OS !== 'web' || !top) return null;
  return <Dialog key={top.id} d={top} />;
}

function Dialog({ d }: { d: DialogRequest }) {
  const t = useTheme();
  const answer = useDialogStore((s) => s.answer);
  const [value, setValue] = useState(d.input?.initial ?? '');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const main = mainButton(d);
  const press = (b: DialogButton | null) => answer(d.id, b, value);

  useEffect(() => {
    if (!d.input) return;
    const h = setTimeout(() => input.current?.focus(), 50);
    return () => clearTimeout(h);
  }, [d.input]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') answer(d.id, null);
    };
    // Capture phase: the text field's own key handling must not swallow Escape.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [answer, d.id]);

  const stacked = d.buttons.length > 2;
  return (
    <View
      testID="app-dialog"
      accessibilityViewIsModal
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1000,
        backgroundColor: 'rgba(8,6,20,0.55)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: t.spacing.s6,
      }}
    >
      <View
        accessibilityRole="alert"
        style={{
          width: '100%',
          maxWidth: 360,
          backgroundColor: t.colors.surface,
          borderRadius: t.radius.r4,
          borderWidth: 1,
          borderColor: t.colors.border,
          padding: t.spacing.s5,
          gap: t.spacing.s3,
          boxShadow: '0 18px 48px rgba(20,8,60,0.35)',
        }}
      >
        <View style={{ height: 4, width: 44, borderRadius: 2, backgroundColor: t.colors.gold }} />
        <Text variant="title2">{d.title}</Text>
        {d.message ? (
          <Text variant="subhead" tone="secondary">
            {d.message}
          </Text>
        ) : null}
        {d.input ? (
          <TextInput
            ref={input}
            testID="app-dialog-input"
            value={value}
            onChangeText={setValue}
            secureTextEntry={d.input.keyboard === 'secure'}
            inputMode={INPUT_MODE[d.input.keyboard]}
            keyboardType={d.input.keyboard === 'decimal' ? 'decimal-pad' : 'default'}
            onSubmitEditing={() => press(main)}
            returnKeyType="done"
            selectTextOnFocus
            accessibilityLabel={d.title}
            style={{
              fontSize: 22,
              fontWeight: '600',
              color: t.colors.text,
              backgroundColor: t.colors.surface2,
              borderWidth: 1.5,
              borderColor: t.colors.primary,
              borderRadius: t.radius.r2,
              paddingHorizontal: t.spacing.s4,
              paddingVertical: t.spacing.s3,
            }}
          />
        ) : null}
        <View
          style={{
            flexDirection: stacked ? 'column' : 'row',
            gap: t.spacing.s2,
            marginTop: t.spacing.s2,
          }}
        >
          {d.buttons.map((b, i) => {
            const isMain = b === main;
            const danger = b.style === 'destructive';
            const cancel = b.style === 'cancel';
            const bg = danger ? t.colors.dangerFill : isMain && !cancel ? t.colors.primaryFill : t.colors.surface2;
            const fg = danger || (isMain && !cancel) ? t.colors.onPrimary : t.colors.text;
            return (
              <Pressable
                key={`${b.text ?? 'OK'}-${i}`}
                testID={`app-dialog-button-${(b.text ?? 'OK').toLowerCase().replace(/\s+/g, '-')}`}
                accessibilityRole="button"
                accessibilityLabel={b.text ?? 'OK'}
                onPress={() => press(b)}
                style={({ pressed }) => ({
                  flex: stacked ? undefined : 1,
                  minHeight: 48,
                  borderRadius: t.radius.r2,
                  backgroundColor: bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: t.spacing.s3,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Text variant="headline" style={{ color: fg }}>
                  {b.text ?? 'OK'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
