/** Building blocks shared by the Intelligence sections: titles, finding and advice cards, deltas. */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import type { Finding } from '../../core/intelligence/detectors';
import type { TopAdvice, TopAction } from '../../core/intelligence/top-advice';
import { Amount, Card, Text } from '../../ui/components';
import { Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import type { Fmt } from './fmt';
import { findingIcon } from './icons';

/** Opens Activity on the month's entries in one category. */
export function openEntries(categoryId: string) {
  router.push({ pathname: '/activity', params: { category: categoryId } });
}

/** The section's own title: one plain question it answers. */
export function SectionTitle({ title, line }: { title: string; line?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="title2" accessibilityRole="header">
        {title}
      </Text>
      {line ? (
        <Text variant="subhead" tone="secondary">
          {line}
        </Text>
      ) : null}
    </View>
  );
}

/** A small uppercase header with an icon, for groups inside a section. */
export function IconHeader({ icon, title, right }: { icon: string; title: string; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2, marginTop: t.spacing.s2 }}>
      <Icon name={icon} size={16} tone="secondary" />
      <Text
        variant="footnote"
        tone="secondary"
        accessibilityRole="header"
        style={{ flex: 1, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600' }}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}

/** A small action link inside a card, 44pt tall. */
export function CardLink({ label, onPress, hint }: { label: string; onPress: () => void; hint?: string }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={6}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: t.spacing.s3,
        borderRadius: t.radius.pill,
        backgroundColor: pressed ? t.colors.surface3 : t.colors.surface2,
      })}
    >
      <Text variant="subhead" tone="accent" style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <Icon name="arrow-forward" size={14} tone="accent" />
    </Pressable>
  );
}

const ACTION_LABEL: Record<Exclude<TopAction, 'none'>, string> = {
  entries: 'See entries',
  people: 'Open Money',
  bills: 'Open EMIs and bills',
  plan: 'Open the plan',
};

/** The button for an action, or null when there is nowhere useful to go. */
function actionLink(action: TopAction, categoryId: string | undefined, onOpenPlan?: () => void) {
  if (action === 'entries' && categoryId)
    return <CardLink label={ACTION_LABEL.entries} onPress={() => openEntries(categoryId)} />;
  if (action === 'people') return <CardLink label={ACTION_LABEL.people} onPress={() => router.push('/money')} />;
  if (action === 'bills') return <CardLink label={ACTION_LABEL.bills} onPress={() => router.push('/emis')} />;
  if (action === 'plan' && onOpenPlan) return <CardLink label={ACTION_LABEL.plan} onPress={onOpenPlan} />;
  return null;
}

function severityColor(t: ReturnType<typeof useTheme>, s: Finding['severity'] | TopAdvice['tone']): string {
  if (s === 'alert') return t.colors.danger;
  if (s === 'warn') return t.colors.warning;
  if (s === 'good') return t.colors.success;
  return t.colors.primary;
}

const SEVERITY_WORD: Record<Finding['severity'], string> = { alert: 'Alert', warn: 'Worth a look', info: 'Noticed' };

/** One Spotted finding: what was seen, the amount, and a way to the entries behind it. */
export function FindingCard({ f, heard, fmt }: { f: Finding; heard: Finding; fmt: Fmt }) {
  const t = useTheme();
  return (
    <Card style={{ gap: t.spacing.s3 }}>
      <View
        accessible
        accessibilityLabel={`${SEVERITY_WORD[f.severity]}. ${f.title}, ${fmt.spokenAmount(f.amount)}. ${heard.detail}`}
        style={{ flexDirection: 'row', gap: t.spacing.s3 }}
      >
        <IconTile name={findingIcon(f.id)} color={severityColor(t, f.severity)} size={40} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.s2 }}>
            <Text variant="headline" style={{ flex: 1 }}>
              {f.title}
            </Text>
            <Amount paise={f.amount} variant="headline" />
          </View>
          <Text variant="subhead" tone="secondary">
            {f.detail}
          </Text>
        </View>
      </View>
      {actionLink(f.action, f.categoryId)}
    </Card>
  );
}

const TONE_ICON: Record<TopAdvice['tone'], string> = {
  warn: 'warning',
  tip: 'information-circle',
  good: 'checkmark-circle',
};
const TONE_WORD: Record<TopAdvice['tone'], string> = { warn: 'Watch out', tip: 'Tip', good: 'Going well' };

/** One "What to do" card: icon, headline, the number, why, and an action. */
export function AdviceItemCard({
  a,
  heard,
  fmt,
  onOpenPlan,
}: {
  a: TopAdvice;
  heard: TopAdvice;
  fmt: Fmt;
  onOpenPlan?: () => void;
}) {
  const t = useTheme();
  const number =
    a.amount != null
      ? a.amountLabel === 'could save a month'
        ? `Could save ${fmt.fmt(a.amount)} a month`
        : fmt.fmt(a.amount)
      : null;
  const heardNumber =
    a.amount != null
      ? a.amountLabel === 'could save a month'
        ? `Could save ${fmt.spoken(a.amount)} a month. `
        : `${fmt.spokenAmount(a.amount)}. `
      : '';
  return (
    <Card style={{ gap: t.spacing.s3 }}>
      <View
        accessible
        accessibilityLabel={`${TONE_WORD[a.tone]}. ${a.title}. ${heardNumber}${heard.body}`}
        style={{ flexDirection: 'row', gap: t.spacing.s3 }}
      >
        <IconTile name={findingIcon(a.id)} color={severityColor(t, a.tone)} size={40} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={TONE_ICON[a.tone]} size={14} color={severityColor(t, a.tone)} />
            <Text variant="caption" tone="secondary" style={{ fontWeight: '600' }}>
              {TONE_WORD[a.tone]}
            </Text>
          </View>
          <Text variant="headline">{a.title}</Text>
          {number ? (
            <Text variant="headline" style={{ fontVariant: ['tabular-nums'], color: severityColor(t, a.tone) }}>
              {number}
            </Text>
          ) : null}
          <Text variant="subhead" tone="secondary">
            {a.body}
          </Text>
        </View>
      </View>
      {actionLink(a.action, a.categoryId, onOpenPlan)}
    </Card>
  );
}

/** "↑ 12%" / "↓ ₹2,000": the change, coloured by whether it is good news. Words carry it for VoiceOver. */
export function Delta({
  delta,
  pct,
  better,
  fmt,
}: {
  delta: number;
  pct: number | null;
  better: boolean | null;
  fmt: Fmt;
}) {
  const t = useTheme();
  if (delta === 0)
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <Icon name="remove" size={14} tone="tertiary" />
        <Text variant="footnote" tone="tertiary">
          Same
        </Text>
      </View>
    );
  const color = better ? t.colors.success : t.colors.warning;
  const text = pct != null ? `${Math.abs(pct)}%` : fmt.fmt(Math.abs(delta));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <Icon name={delta > 0 ? 'arrow-up' : 'arrow-down'} size={14} color={color} />
      <Text variant="footnote" style={{ color, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
        {text}
      </Text>
    </View>
  );
}

/** One labelled figure in a row of three (the hero's working). */
export function Figure({
  sign,
  label,
  paise,
  heard,
  note,
}: {
  sign?: '−' | '';
  label: string;
  paise: number;
  heard: string;
  note?: string;
}) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={heard}
      style={{
        flexGrow: 1,
        flexBasis: 92,
        minWidth: 92,
        gap: 2,
        backgroundColor: t.colors.surface2,
        borderRadius: t.radius.r2,
        paddingVertical: t.spacing.s2,
        paddingHorizontal: t.spacing.s3,
      }}
    >
      <Text variant="caption" tone="secondary" style={{ fontWeight: '600' }} numberOfLines={2}>
        {sign ? `${sign} ${label}` : label}
      </Text>
      <Amount paise={paise} variant="headline" />
      {note ? (
        <Text variant="caption" tone="tertiary" numberOfLines={2}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}
