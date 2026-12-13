import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { diffDays, formatDateShort } from '../../core/dates';
import { dayLabel, timeAgo } from '../../core/format';
import { formatINR } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { dismissSuggestion, emiOverview, emiSuggestions, type ObligationCard } from '../../data/services/emi';
import { MANDATE_SHORT, ordinal, STATUS, typeEmoji } from '../../features/emi/labels';
import { useAccounts } from '../../hooks/useAccounts';
import { useData } from '../../hooks/useData';
import { notificationsAllowed, requestNotificationPermission, syncNotifications } from '../../notify/scheduler';
import { notifyDataChanged } from '../../state/data-store';
import { safeLog } from '../../security/privacy';
import { useUiStore } from '../../state/ui-store';
import {
  Amount,
  Avatar,
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  ProgressBar,
  Ring,
  Screen,
  SectionHeader,
  Text,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';

function ObligationRow({ c, accountLabel }: { c: ObligationCard; accountLabel: string | null }) {
  const t = useTheme();
  const o = c.obligation;
  const status = c.problem ? STATUS[c.problem.status] : c.next ? STATUS[c.next.status] : null;
  const privacy = useUiStore((s) => s.privacyMode);
  const sub = [`${ordinal(o.dueDay)} of every month`, accountLabel, MANDATE_SHORT[o.mandate]]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/emi/[id]', params: { id: o.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${o.name}, ${o.amount == null ? 'amount varies' : privacy ? 'amount hidden' : formatINR(o.amount)}, ${sub}${c.total ? `, ${c.paidCount} of ${c.total} paid` : ''}${status ? `, ${status.label}` : ''}`}
      style={({ pressed }) => ({ gap: t.spacing.s2, paddingVertical: t.spacing.s2, opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <Avatar emoji={typeEmoji(o.type)} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="callout" style={{ fontWeight: '600' }} numberOfLines={1}>
            {o.name}
          </Text>
          <Text variant="footnote" tone="secondary" numberOfLines={2}>
            {sub}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          {o.amount != null ? <Amount paise={o.amount} variant="callout" /> : <Text variant="footnote">Varies</Text>}
          {status ? (
            <Text
              variant="caption"
              tone={
                status.tone === 'danger'
                  ? 'danger'
                  : status.tone === 'success'
                    ? 'success'
                    : status.tone === 'warning'
                      ? 'warning'
                      : 'tertiary'
              }
            >
              {status.label}
            </Text>
          ) : null}
        </View>
      </View>
      {c.total ? <ProgressBar value={c.paidCount / c.total} label={`${c.paidCount} of ${c.total} EMIs paid`} /> : null}
    </Pressable>
  );
}

export default function Emis() {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const accounts = useAccounts(true);
  const { data, reload } = useData(async (ctx) => {
    const [ov, sug, allowed] = await Promise.all([
      emiOverview(ctx),
      emiSuggestions(ctx),
      notificationsAllowed().catch(() => false),
    ]);
    return { ov, sug, allowed };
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
      <Text variant="title2" tone="accent">
        +
      </Text>
    </Pressable>
  );

  if (!data)
    return (
      <Screen title="EMIs" right={addBtn}>
        {null}
      </Screen>
    );
  const { ov, sug, allowed } = data;

  const suggestionBanners = sug.suggestions.slice(0, 2).map((s) => (
    <Card key={s.merchantKey}>
      <Text variant="headline">{s.type === 'emi' ? 'Looks like an EMI' : 'Looks like a subscription'}</Text>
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
      <Screen title="EMIs" right={addBtn}>
        {suggestionBanners}
        <EmptyState
          emoji="🧾"
          title="No EMIs yet"
          line="Add your EMIs and bills. You'll get a reminder before each due date, a heads-up when an account is short, and an alert if one is taken twice."
          primary={{ label: 'Add your first EMI', onPress: add }}
        />
      </Screen>
    );
  }

  const m = ov.month;
  const next = ov.next;
  const daysLeft = next ? diffDays(ov.today, next.instalment.dueDate) : 0;

  return (
    <Screen title="EMIs" right={addBtn}>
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

      {!allowed ? (
        <Card>
          <Text variant="headline">Turn on reminders</Text>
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

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s4 }}>
          <Ring
            value={m.total ? m.paid / m.total : 0}
            label={`This month: ${m.paidCount} of ${m.count} paid${privacy ? '' : `, ${formatINR(m.paid)} of ${formatINR(m.total)}`}`}
          >
            <Text variant="headline">{`${m.paidCount}/${m.count}`}</Text>
            <Text variant="caption" tone="secondary">
              paid
            </Text>
          </Ring>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="footnote" tone="secondary">
              This month
            </Text>
            <Amount paise={m.total} variant="title2" />
            <Text variant="footnote" tone={m.due ? 'warning' : 'success'}>
              {m.due
                ? privacy
                  ? 'Some still to go'
                  : `${formatINR(m.due)} still to go`
                : m.count
                  ? 'All paid'
                  : 'Nothing due'}
            </Text>
          </View>
        </View>
      </Card>

      {next ? (
        <Card>
          <Text variant="footnote" tone="secondary">
            Next due
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="headline" style={{ flex: 1 }}>
              {next.obligation.name}
            </Text>
            {(next.instalment.amount ?? next.obligation.amount) != null ? (
              <Amount paise={(next.instalment.amount ?? next.obligation.amount)!} variant="headline" />
            ) : (
              <Text variant="headline">Varies</Text>
            )}
          </View>
          <Text tone="secondary">
            {`${dayLabel(next.instalment.dueDate)} · ${daysLeft === 0 ? 'today' : daysLeft === 1 ? 'in 1 day' : `in ${daysLeft} days`}${accLabel(next.obligation.debitAccountId) ? ` · ${accLabel(next.obligation.debitAccountId)}` : ''}`}
          </Text>
          {next.obligation.mandate !== 'manual' ? (
            <Text variant="footnote" tone="tertiary">
              {"On AutoPay. Don't pay it manually, or it may be taken twice."}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {ov.needs.length ? (
        <>
          <SectionHeader title="Keep in accounts" />
          <Card>
            {ov.needs.map((n) => (
              <View
                key={n.accountId}
                style={{ gap: 4, paddingVertical: t.spacing.s1 }}
                accessible
                accessibilityLabel={`${n.label}: needs ${privacy ? 'amount hidden' : formatINR(n.required)} by ${formatDateShort(n.windowEnd)}. ${n.status === 'unknown' ? 'Balance unknown' : n.status === 'short' ? `Short by ${privacy ? 'an amount' : formatINR(n.short)}` : 'Enough'}`}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text variant="callout" style={{ fontWeight: '600' }}>
                    {n.label}
                  </Text>
                  <Chip
                    label={
                      n.status === 'ok'
                        ? 'OK'
                        : n.status === 'short'
                          ? privacy
                            ? 'Short'
                            : `Short ${formatINR(n.short)}`
                          : 'Balance unknown'
                    }
                    tone={n.status === 'ok' ? 'success' : n.status === 'short' ? 'danger' : 'warning'}
                    selected
                  />
                </View>
                <Text variant="footnote" tone="secondary">
                  {`Needs ${privacy ? '₹••••' : formatINR(n.required)} for ${n.items.length === 1 ? '1 payment' : `${n.items.length} payments`} by ${formatDateShort(n.windowEnd)}${ov.salary ? ' (next salary)' : ''}`}
                </Text>
                <Text variant="footnote" tone="tertiary">
                  {n.available != null
                    ? `Last balance ${privacy ? '₹••••' : formatINR(n.available)}, ${timeAgo(n.balanceAt)}`
                    : 'No balance seen in a bank message yet'}
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {ov.upcoming.length ? (
        <>
          <SectionHeader title="Next 30 days" />
          <Card>
            {ov.upcoming.map((u) => (
              <View
                key={u.instalment.id}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  minHeight: 44,
                  alignItems: 'center',
                  gap: t.spacing.s2,
                }}
              >
                <Text variant="subhead" style={{ flex: 1 }} numberOfLines={2}>
                  {`${dayLabel(u.instalment.dueDate)} · ${u.obligation.name}`}
                </Text>
                {(u.instalment.amount ?? u.obligation.amount) != null ? (
                  <Amount paise={(u.instalment.amount ?? u.obligation.amount)!} variant="subhead" />
                ) : (
                  <Text variant="subhead">Varies</Text>
                )}
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {suggestionBanners}

      <SectionHeader title="Active" />
      <Card>
        {ov.cards.map((c) => (
          <ObligationRow key={c.obligation.id} c={c} accountLabel={accLabel(c.obligation.debitAccountId)} />
        ))}
      </Card>
      <Button label="Add EMI or bill" kind="secondary" onPress={add} />
    </Screen>
  );
}
