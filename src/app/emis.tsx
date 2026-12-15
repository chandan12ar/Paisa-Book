import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { diffDays, formatDateShort, monthLabel } from '../core/dates';
import { isLoan, loanProgress, monthlyOutflow, yearlyCost } from '../core/emi/outlook';
import { addMonths } from '../core/emi/schedule';
import { timeAgo } from '../core/format';
import { formatINR, MASKED_AMOUNT } from '../core/money';
import { appCtx } from '../data/app-ctx';
import { listInstalments, type InstalmentView, type ObligationView } from '../data/repos/obligations';
import { dismissSuggestion, emiOverview, emiSuggestions, type ObligationCard } from '../data/services/emi';
import { MANDATE_SHORT, ordinal, STATUS } from '../features/emi/labels';
import { useAccounts } from '../hooks/useAccounts';
import { useData } from '../hooks/useData';
import { notificationsAllowed, requestNotificationPermission, syncNotifications } from '../notify/scheduler';
import { safeLog } from '../security/privacy';
import { notifyDataChanged } from '../state/data-store';
import { useUiStore } from '../state/ui-store';
import { Columns } from '../ui/charts';
import {
  Amount,
  Banner,
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Ring,
  Screen,
  SectionHeader,
  Text,
} from '../ui/components';
import { StatusPill, type PillTone } from '../ui/components/StatusPill';
import { ACCOUNT_ICON, Icon, IconTile, OBLIGATION_ICON } from '../ui/icons';
import { useTheme } from '../ui/theme';

type Due = { obligation: ObligationView; instalment: InstalmentView };

const PILL: Record<string, PillTone> = { default: 'neutral', success: 'success', warning: 'warning', danger: 'danger' };

function useMoney() {
  const privacy = useUiStore((s) => s.privacyMode);
  return { privacy, money: (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p)) };
}

/** A calendar-style chip: weekday over day number. */
function DateChip({ date, strong }: { date: string; strong?: boolean }) {
  const t = useTheme();
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${date}T00:00:00Z`).getUTCDay()]!;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: 48,
        paddingVertical: 6,
        alignItems: 'center',
        borderRadius: t.radius.r2,
        backgroundColor: strong ? `${t.colors.primary}26` : t.colors.surface2,
      }}
    >
      <Text variant="caption" style={{ color: strong ? t.colors.primary : t.colors.text2 }}>
        {wd.toUpperCase()}
      </Text>
      <Text variant="headline" style={{ color: strong ? t.colors.primary : t.colors.text }}>
        {String(Number(date.slice(8, 10)))}
      </Text>
    </View>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'success' | 'warning' | 'primary' }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="headline" tone={tone ?? 'primary'} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function LoanCard({ c, accountLabel }: { c: ObligationCard; accountLabel: string | null }) {
  const t = useTheme();
  const { privacy, money } = useMoney();
  const o = c.obligation;
  const p = loanProgress(o, c.paidCount);
  const status = c.problem ? STATUS[c.problem.status] : c.next ? STATUS[c.next.status] : null;
  const sub = [o.lender, accountLabel].filter(Boolean).join(' · ');
  const leftLine = [
    p.amountLeft != null ? `${money(p.amountLeft)} left` : null,
    p.endMonth ? `ends ${monthLabel(p.endMonth, 'short')}` : 'no end date',
  ]
    .filter(Boolean)
    .join(', ');
  const progressText = p.total ? `${p.paid} of ${p.total} paid` : `${p.paid} paid`;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/emi/[id]', params: { id: o.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${o.name}, ${o.amount == null ? 'amount varies' : privacy ? 'amount hidden' : formatINR(o.amount)} a month, due the ${ordinal(o.dueDay)}. ${progressText}. ${leftLine}${status ? `. ${status.label}` : ''}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
    >
      <Card style={{ gap: t.spacing.s3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name={OBLIGATION_ICON[o.type] ?? 'receipt'} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline" numberOfLines={1}>
              {o.name}
            </Text>
            <Text variant="footnote" tone="secondary" numberOfLines={1}>
              {sub || MANDATE_SHORT[o.mandate]}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            {o.amount != null ? <Amount paise={o.amount} variant="headline" /> : <Text variant="headline">Varies</Text>}
            <Text variant="caption" tone="secondary">{`due ${ordinal(o.dueDay)}`}</Text>
          </View>
          <Icon name="chevron-forward" size={18} tone="tertiary" />
        </View>
        {p.fraction != null ? (
          <ProgressBar value={p.fraction} color={t.colors.success} label={`${progressText}`} />
        ) : null}
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.s2 }}
        >
          <Text variant="footnote" style={{ fontWeight: '600' }}>
            {progressText}
          </Text>
          <Text variant="footnote" tone="secondary" style={{ flexShrink: 1, textAlign: 'right' }} numberOfLines={1}>
            {leftLine}
          </Text>
        </View>
        {status && status.tone !== 'default' ? <StatusPill label={status.label} tone={PILL[status.tone]} /> : null}
      </Card>
    </Pressable>
  );
}

function BillRow({ c, accountLabel, last }: { c: ObligationCard; accountLabel: string | null; last: boolean }) {
  const t = useTheme();
  const { privacy, money } = useMoney();
  const o = c.obligation;
  const yearly = yearlyCost(o);
  const sub = [`due ${ordinal(o.dueDay)}`, accountLabel, yearly != null ? `${money(yearly)} a year` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/emi/[id]', params: { id: o.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${o.name}, ${o.amount == null ? 'amount varies' : privacy ? 'amount hidden' : `${formatINR(o.amount)} a month`}, ${sub}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s3,
        minHeight: 56,
        paddingVertical: t.spacing.s2,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: t.colors.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <IconTile name={OBLIGATION_ICON[o.type] ?? 'receipt'} color={t.colors.info} size={34} />
      <View style={{ flex: 1 }}>
        <Text variant="callout" numberOfLines={1}>
          {o.name}
        </Text>
        <Text variant="footnote" tone="secondary" numberOfLines={2}>
          {sub}
        </Text>
      </View>
      {o.amount != null ? <Amount paise={o.amount} variant="callout" /> : <Text variant="callout">Varies</Text>}
      <Icon name="chevron-forward" size={18} tone="tertiary" />
    </Pressable>
  );
}

function DueRow({ x, today, accountLabel }: { x: Due; today: string; accountLabel: string | null }) {
  const t = useTheme();
  const { privacy } = useMoney();
  const s = STATUS[x.instalment.status];
  const amount = x.instalment.amount ?? x.obligation.amount;
  const days = diffDays(today, x.instalment.dueDate);
  const when =
    x.instalment.status === 'paid'
      ? null
      : days === 0
        ? 'today'
        : days === 1
          ? 'tomorrow'
          : days > 1
            ? `in ${days} days`
            : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/emi/[id]', params: { id: x.obligation.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${formatDateShort(x.instalment.dueDate)}, ${x.obligation.name}, ${amount == null ? 'amount varies' : privacy ? 'amount hidden' : formatINR(amount)}, ${s.label}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s3,
        minHeight: 56,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <DateChip date={x.instalment.dueDate} strong={days >= 0 && days <= 3 && x.instalment.status !== 'paid'} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="callout" numberOfLines={1}>
          {x.obligation.name}
        </Text>
        <Text variant="footnote" tone="secondary" numberOfLines={1}>
          {[when, accountLabel].filter(Boolean).join(' · ') || MANDATE_SHORT[x.obligation.mandate]}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {amount != null ? <Amount paise={amount} variant="callout" /> : <Text variant="callout">Varies</Text>}
        <StatusPill
          label={s.label}
          tone={PILL[s.tone]}
          icon={x.instalment.status === 'paid' ? 'checkmark' : undefined}
        />
      </View>
    </Pressable>
  );
}

export default function Emis() {
  const t = useTheme();
  const { privacy, money } = useMoney();
  const accounts = useAccounts(true);
  const { data, reload } = useData(async (ctx) => {
    const [ov, sug, allowed] = await Promise.all([
      emiOverview(ctx),
      emiSuggestions(ctx),
      notificationsAllowed().catch(() => false),
    ]);
    const month = ov.today.slice(0, 7);
    const nextMonth = addMonths(month, 1);
    const ids = ov.cards.map((c) => c.obligation.id);
    const insts = ids.length
      ? await listInstalments(ctx, { obligationIds: ids, from: `${month}-01`, to: `${nextMonth}-31` })
      : [];
    return { ov, sug, allowed, insts };
  }, []);
  const [asking, setAsking] = useState(false);
  const accLabel = (id: string | null) => (id ? (accounts.byId.get(id)?.label ?? null) : null);
  const add = () => router.push('/emi/edit');
  const addBtn = (
    <Pressable
      onPress={add}
      accessibilityRole="button"
      accessibilityLabel="Add EMI or bill"
      hitSlop={12}
      style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name="add-circle" size={30} tone="accent" />
    </Pressable>
  );

  if (!data)
    return (
      <Screen>
        <Stack.Screen options={{ headerRight: () => addBtn }} />
        {null}
      </Screen>
    );
  const { ov, sug, allowed, insts } = data;

  const suggestionCards = sug.suggestions.slice(0, 2).map((s) => (
    <Card key={s.merchantKey}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <IconTile name="sparkles" size={36} />
        <Text variant="headline" style={{ flex: 1 }}>
          {s.type === 'emi' ? 'Looks like an EMI' : 'Looks like a subscription'}
        </Text>
      </View>
      <Text tone="secondary">{`${s.name}${privacy ? '' : ` ${formatINR(s.amount)}`} around the ${ordinal(s.dueDay)}${accLabel(s.accountId) ? ` from ${accLabel(s.accountId)}` : ''}, seen ${s.seen} months in a row.`}</Text>
      <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
        <View style={{ flex: 1 }}>
          <Button
            label="Add it"
            onPress={() =>
              router.push({
                pathname: '/emi/edit',
                params: {
                  name: s.name,
                  amount: String(s.amount),
                  dueDay: String(s.dueDay),
                  accountId: s.accountId ?? '',
                  mandate: s.mandate,
                  type: s.type,
                  startDate: s.lastDate,
                },
              })
            }
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label="Not an EMI"
            kind="secondary"
            onPress={() => {
              void dismissSuggestion(appCtx(), s.merchantKey)
                .then(() => notifyDataChanged())
                .catch((e: unknown) => safeLog('dismiss suggestion failed', String(e)));
            }}
          />
        </View>
      </View>
    </Card>
  ));

  if (!ov.cards.length) {
    return (
      <Screen>
        <Stack.Screen options={{ headerRight: () => addBtn }} />
        {suggestionCards}
        <EmptyState
          icon="receipt"
          title="No EMIs yet"
          line="Add your EMIs and bills. You'll get a reminder before each due date, a heads-up when an account is short, and an alert if one is taken twice."
          primary={{ label: 'Add EMI', onPress: add }}
        />
      </Screen>
    );
  }

  const m = ov.month;
  const thisMonth = ov.today.slice(0, 7);
  const nextMonth = addMonths(thisMonth, 1);
  const next = ov.next;
  const daysLeft = next ? diffDays(ov.today, next.instalment.dueDate) : 0;
  const loans = ov.cards.filter((c) => isLoan(c.obligation));
  const others = ov.cards.filter((c) => !isLoan(c.obligation));
  const othersYearly = others.reduce((s, c) => s + (yearlyCost(c.obligation) ?? 0), 0);
  const othersVary = others.some((c) => c.obligation.amount == null);

  // Timeline: this month and next, skipped ones left out.
  const byId = new Map(ov.cards.map((c) => [c.obligation.id, c.obligation]));
  const dues: Due[] = insts
    .filter((i) => i.status !== 'skipped' && byId.has(i.obligationId))
    .map((i) => ({ obligation: byId.get(i.obligationId)!, instalment: i }))
    .sort((a, b) => a.instalment.dueDate.localeCompare(b.instalment.dueDate));
  const timeline = [thisMonth, nextMonth]
    .map((mo) => ({ month: mo, items: dues.filter((x) => x.instalment.dueDate.startsWith(mo)) }))
    .filter((g) => g.items.length);

  // Outflow chart: EMIs (loans) only, the next 12 months.
  const loanTerms = loans.map((c) => c.obligation);
  const outflow = monthlyOutflow(loanTerms, thisMonth, 12);
  const showChart = loanTerms.some((o) => o.amount != null) && outflow.some((x) => x.total > 0);
  const finishes = outflow.flatMap((x) =>
    x.finishing.map((id) => ({ month: x.month, name: byId.get(id)?.name ?? 'A loan' })),
  );

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => addBtn }} />
      {ov.alerts.map((a) => (
        <Banner
          key={a.instalment.id}
          tone="danger"
          title={
            a.instalment.status === 'double_debited'
              ? `${a.obligation.name} was taken twice`
              : `No debit seen for ${a.obligation.name}`
          }
          line={
            a.instalment.status === 'double_debited'
              ? 'Tap for both debits and a ready dispute note.'
              : `Due ${formatDateShort(a.instalment.dueDate)}. Tap if you paid another way.`
          }
          onPress={() =>
            router.push({ pathname: '/emi/[id]', params: { id: a.obligation.id, focus: a.instalment.id } })
          }
        />
      ))}

      {/* Hero: this month at a glance. */}
      <Card style={{ gap: t.spacing.s4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s4 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="footnote" tone="secondary">
              {`EMIs this month · ${monthLabel(thisMonth, 'long')}`}
            </Text>
            <Amount paise={m.total} variant="largeTitle" />
            <Text variant="footnote" tone={m.due ? 'warning' : 'success'}>
              {m.count === 0 ? 'Nothing due this month' : m.due ? `${m.count - m.paidCount} still to go` : 'All paid'}
            </Text>
          </View>
          <Ring
            value={m.total ? m.paid / m.total : m.count ? m.paidCount / m.count : 0}
            size={84}
            stroke={9}
            label={`This month: ${m.paidCount} of ${m.count} paid${privacy ? '' : `, ${formatINR(m.paid)} of ${formatINR(m.total)}`}`}
          >
            <Text variant="headline">{`${m.paidCount}/${m.count}`}</Text>
            <Text variant="caption" tone="secondary">
              paid
            </Text>
          </Ring>
        </View>
        <View
          style={{
            flexDirection: 'row',
            gap: t.spacing.s3,
            paddingTop: t.spacing.s3,
            borderTopWidth: 1,
            borderTopColor: t.colors.border,
          }}
        >
          <Stat label="Paid so far" value={money(m.paid)} tone="success" />
          <Stat label="Still due" value={money(m.due)} tone={m.due ? 'warning' : 'primary'} />
          <Stat label="Next due" value={next ? formatDateShort(next.instalment.dueDate) : 'None'} />
        </View>
        {next ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
            <Icon name="time-outline" size={16} tone="secondary" />
            <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
              {`${next.obligation.name} ${daysLeft === 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`}${accLabel(next.obligation.debitAccountId) ? ` from ${accLabel(next.obligation.debitAccountId)}` : ''}`}
              {next.obligation.mandate !== 'manual' ? ". On AutoPay: don't pay it by hand." : ''}
            </Text>
          </View>
        ) : null}
      </Card>

      {!allowed ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
            <IconTile name="notifications" color={t.colors.warning} size={36} />
            <Text variant="headline" style={{ flex: 1 }}>
              Turn on reminders
            </Text>
          </View>
          <Text tone="secondary">
            A nudge 3 days and 1 day before each due date, and an alert if an account is short. Everything stays on this
            phone.
          </Text>
          <Button
            label="Allow notifications"
            loading={asking}
            onPress={() => {
              setAsking(true);
              void requestNotificationPermission()
                .then(async (ok) => {
                  if (ok) await syncNotifications(appCtx());
                  else
                    Alert.alert(
                      'Notifications are off',
                      'You can turn them on later in iPhone Settings › Expo Go › Notifications.',
                    );
                  reload();
                })
                .finally(() => setAsking(false));
            }}
          />
        </Card>
      ) : null}

      {ov.needs.length ? (
        <>
          <SectionHeader title="Balance to keep" />
          <Card style={{ gap: 0 }}>
            {ov.needs.map((n, idx) => {
              const acct = accounts.byId.get(n.accountId);
              const pill =
                n.status === 'ok'
                  ? { label: 'Enough', tone: 'success' as const, icon: 'checkmark' }
                  : n.status === 'short'
                    ? {
                        label: privacy ? 'Short' : `Short ${formatINR(n.short)}`,
                        tone: 'danger' as const,
                        icon: 'alert',
                      }
                    : { label: 'Balance unknown', tone: 'warning' as const, icon: 'help' };
              return (
                <View
                  key={n.accountId}
                  accessible
                  accessibilityLabel={`${n.label}: keep ${privacy ? 'amount hidden' : formatINR(n.required)} by ${formatDateShort(n.windowEnd)}. ${pill.label}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: t.spacing.s3,
                    paddingVertical: t.spacing.s3,
                    borderBottomWidth: idx === ov.needs.length - 1 ? 0 : 1,
                    borderBottomColor: t.colors.border,
                  }}
                >
                  <IconTile name={ACCOUNT_ICON[acct?.type ?? 'savings'] ?? 'business'} size={34} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="callout" numberOfLines={1}>
                      {n.label}
                    </Text>
                    <Text variant="footnote" tone="secondary">
                      {`Keep ${money(n.required)} for ${n.items.length === 1 ? '1 payment' : `${n.items.length} payments`} by ${formatDateShort(n.windowEnd)}${ov.salary ? ' (next salary)' : ''}`}
                    </Text>
                    <Text variant="caption" tone="tertiary">
                      {n.available != null
                        ? `Last balance ${money(n.available)}, ${timeAgo(n.balanceAt)}`
                        : 'No balance seen in a bank message yet'}
                    </Text>
                  </View>
                  <StatusPill label={pill.label} tone={pill.tone} icon={pill.icon} />
                </View>
              );
            })}
          </Card>
        </>
      ) : null}

      {timeline.map((g) => (
        <View key={g.month} style={{ gap: t.spacing.s2 }}>
          <SectionHeader
            title={
              g.month === thisMonth
                ? `Due in ${monthLabel(g.month, 'long')}`
                : `Next month · ${monthLabel(g.month, 'long')}`
            }
          />
          <Card style={{ gap: t.spacing.s1 }}>
            {g.items.map((x) => (
              <DueRow
                key={x.instalment.id}
                x={x}
                today={ov.today}
                accountLabel={accLabel(x.obligation.debitAccountId)}
              />
            ))}
          </Card>
        </View>
      ))}

      {showChart ? (
        <>
          <SectionHeader title="EMI outflow, next 12 months" />
          <Card style={{ gap: t.spacing.s3 }}>
            <Text variant="headline">When your EMIs go down</Text>
            <Columns
              items={outflow.map((x) => ({
                key: x.month,
                label: monthLabel(x.month, 'abbr').slice(0, 3),
                longLabel: monthLabel(x.month, 'long'),
                values: [x.total],
                highlight: x.month === thisMonth,
              }))}
              series={[{ key: 'emi', label: 'EMIs', color: t.colors.series[0]! }]}
              emptyLabel="No EMIs in the next 12 months"
            />
            {finishes.length ? (
              <View style={{ gap: t.spacing.s2 }}>
                {finishes.map((f) => (
                  <View
                    key={`${f.month}-${f.name}`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}
                  >
                    <Icon name="flag-outline" size={16} tone="success" />
                    <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
                      {`${f.name} ends in ${monthLabel(f.month, 'long')}`}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text variant="footnote" tone="tertiary">
                No loan finishes in the next 12 months.
              </Text>
            )}
          </Card>
        </>
      ) : null}

      {suggestionCards}

      {loans.length ? (
        <>
          <SectionHeader title={`Loans · ${loans.length}`} />
          {loans.map((c) => (
            <LoanCard key={c.obligation.id} c={c} accountLabel={accLabel(c.obligation.debitAccountId)} />
          ))}
        </>
      ) : null}

      {others.length ? (
        <>
          <SectionHeader title="Bills and subscriptions" />
          <Card style={{ gap: 0 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                paddingBottom: t.spacing.s2,
              }}
            >
              <Text variant="footnote" tone="secondary">
                Cost in a year
              </Text>
              <Text variant="headline">{`${money(othersYearly)}${othersVary ? ' + bills that vary' : ''}`}</Text>
            </View>
            {others.map((c, idx) => (
              <BillRow
                key={c.obligation.id}
                c={c}
                accountLabel={accLabel(c.obligation.debitAccountId)}
                last={idx === others.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}

      <Button label="Add EMI or bill" kind="secondary" onPress={add} />
    </Screen>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../ui/ScreenError';
