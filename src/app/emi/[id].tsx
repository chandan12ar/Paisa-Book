import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Share, View } from 'react-native';

import { formatDate, formatDateShort, monthLabel, todayIST } from '../../core/dates';
import { bankNote, lenderNote, type DisputeInput } from '../../core/emi/dispute';
import { loanProgress } from '../../core/emi/outlook';
import { payoffSummary, prepaySaving } from '../../core/emi/payoff';
import { PAY_METHOD_LABELS } from '../../core/format';
import { formatINR, parseAmountToPaise } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { getObligation, listInstalments, setObligationActive, type InstalmentView } from '../../data/repos/obligations';
import type { TxnView } from '../../data/repos/transactions';
import { markPaidManually, obligationTxns, resolveDouble, skipInstalment, unlinkTxn } from '../../data/services/emi';
import { MANDATE_SHORT, ordinal, STATUS } from '../../features/emi/labels';
import { useAccounts } from '../../hooks/useAccounts';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { useUiStore } from '../../state/ui-store';
import {
  Amount,
  Button,
  Card,
  Chip,
  EmptyState,
  ListRow,
  Ring,
  Screen,
  SectionHeader,
  Text,
  TextField,
} from '../../ui/components';
import { StatusPill, type PillTone } from '../../ui/components/StatusPill';
import { Icon, IconTile, OBLIGATION_ICON } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

const PILL: Record<string, PillTone> = { default: 'neutral', success: 'success', warning: 'warning', danger: 'danger' };

async function act(fn: () => Promise<void>) {
  try {
    await fn();
    notifyDataChanged();
  } catch (e) {
    safeLog('emi action failed', String(e));
    Alert.alert('Not saved', 'Something went wrong. Try again.');
  }
}

function ProblemCard({ inst, txns, dispute }: { inst: InstalmentView; txns: TxnView[]; dispute: DisputeInput | null }) {
  const t = useTheme();
  const mine = txns.filter((x) => inst.paidTxnIds.includes(x.id));
  if (inst.status === 'double_debited') {
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="copy" color={t.colors.danger} size={36} />
          <Text variant="headline" tone="danger" style={{ flex: 1 }}>
            {`Taken twice for ${formatDateShort(inst.dueDate)}`}
          </Text>
        </View>
        {mine.map((x) => (
          <ListRow
            key={x.id}
            title={`${formatINR(x.amount)} · ${PAY_METHOD_LABELS[x.payMethod] ?? x.payMethod}`}
            subtitle={`${formatDate(x.date)}${x.time ? ` at ${x.time}` : ''}${x.reference ? ` · ref ${x.reference}` : ''}`}
            right={
              <Chip
                label="Not this EMI"
                accessibilityLabel={`This ${formatINR(x.amount)} payment is not this EMI`}
                onPress={() => void act(() => unlinkTxn(appCtx(), x.id))}
              />
            }
          />
        ))}
        <Text variant="footnote" tone="secondary">
          Ask the lender to refund the extra payment. Notes are ready below; nothing is sent from the app.
        </Text>
        {dispute ? (
          <View style={{ gap: t.spacing.s2 }}>
            <Button
              label="Share note for the lender"
              onPress={() => void Share.share({ message: lenderNote(dispute) })}
            />
            <Button
              label="Share note for the bank"
              kind="secondary"
              onPress={() => void Share.share({ message: bankNote(dispute) })}
            />
          </View>
        ) : null}
        <Button
          label="Sorted: refund received"
          kind="ghost"
          onPress={() => void act(() => resolveDouble(appCtx(), inst.id, 'Refund received'))}
        />
      </Card>
    );
  }
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <IconTile name="alert-circle" color={t.colors.danger} size={36} />
        <Text variant="headline" tone="danger" style={{ flex: 1 }}>
          {`No debit seen for ${formatDateShort(inst.dueDate)}`}
        </Text>
      </View>
      <Text tone="secondary">
        If the money went out, the bank message may not have reached me. Otherwise check with the lender to avoid a late
        fee.
      </Text>
      <Button label="I paid it another way" onPress={() => void act(() => markPaidManually(appCtx(), inst.id))} />
      <Button
        label="Skip this month"
        kind="secondary"
        onPress={() => void act(() => skipInstalment(appCtx(), inst.id))}
      />
    </Card>
  );
}

export default function EmiDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const privacy = useUiStore((s) => s.privacyMode);
  const accounts = useAccounts(true);
  const [prepay, setPrepay] = useState('');
  const { data } = useData(
    async (ctx) => {
      const o = await getObligation(ctx, id);
      if (!o) return null;
      const insts = await listInstalments(ctx, { obligationIds: [o.id] });
      return { o, insts, txns: await obligationTxns(ctx, insts) };
    },
    [id],
  );

  if (data === null) {
    return (
      <Screen>
        <EmptyState
          icon="file-tray"
          title="This EMI was deleted"
          primary={{ label: 'Back', onPress: () => router.back() }}
        />
      </Screen>
    );
  }
  if (!data) return <Screen>{null}</Screen>;
  const { o, insts, txns } = data;
  const acc = o.debitAccountId ? accounts.byId.get(o.debitAccountId) : undefined;
  const paidCount = insts.filter((i) => i.status === 'paid' || i.status === 'double_debited').length;
  const payoff = payoffSummary(o, paidCount);
  const progress = loanProgress(o, paidCount);
  const money = (p: number) => (privacy ? '₹••••' : formatINR(p));
  const history = [...txns].sort((a, b) => b.date.localeCompare(a.date));
  const prepayPaise = prepay.trim() ? parseAmountToPaise(prepay) : null;
  const saving =
    prepayPaise && o.principal != null && o.ratePct != null && o.amount != null
      ? prepaySaving(o.principal, o.ratePct, o.amount, paidCount, prepayPaise)
      : null;
  const problems = insts.filter((i) => i.status === 'double_debited' || (i.status === 'missed' && !i.resolvedAt));
  const today = todayIST();
  const shown = [...insts.filter((i) => i.dueDate <= today), ...insts.filter((i) => i.dueDate > today).slice(0, 6)];
  const disputeFor = (inst: InstalmentView): DisputeInput | null => {
    const mine = txns.filter((x) => inst.paidTxnIds.includes(x.id));
    if (mine.length < 2) return null;
    return {
      obligationName: o.name,
      lender: o.lender,
      dueDate: inst.dueDate,
      expected: inst.amount ?? o.amount ?? mine[0]!.amount,
      accountLabel: acc?.label ?? 'my account',
      debits: mine.map((x) => ({
        date: x.date,
        time: x.time,
        amount: x.amount,
        reference: x.reference,
        channel: PAY_METHOD_LABELS[x.payMethod] ?? x.payMethod,
      })),
    };
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: o.name,
          headerRight: () => (
            <Button
              label="Edit"
              kind="ghost"
              onPress={() => router.push({ pathname: '/emi/edit', params: { id: o.id } })}
            />
          ),
        }}
      />
      <Screen>
        <Card style={{ gap: t.spacing.s4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
            <IconTile name={OBLIGATION_ICON[o.type] ?? 'receipt'} size={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="title2" numberOfLines={2}>
                {o.name}
              </Text>
              <Text variant="footnote" tone="secondary">
                {[o.lender, acc?.label, MANDATE_SHORT[o.mandate]].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s4 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="footnote" tone="secondary">
                Every month
              </Text>
              {o.amount != null ? (
                <Amount paise={o.amount} variant="largeTitle" />
              ) : (
                <Text variant="title1">Varies</Text>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s1 }}>
                <Icon name="calendar-outline" size={14} tone="secondary" />
                <Text variant="footnote" tone="secondary">{`Due the ${ordinal(o.dueDay)}`}</Text>
              </View>
            </View>
            {progress.fraction != null ? (
              <Ring
                value={progress.fraction}
                size={96}
                label={`${progress.paid} of ${progress.total} paid${progress.endMonth ? `, ends ${monthLabel(progress.endMonth, 'long')}` : ''}`}
              >
                <Text variant="headline">{`${progress.paid}/${progress.total}`}</Text>
                <Text variant="caption" tone="secondary">
                  paid
                </Text>
              </Ring>
            ) : null}
          </View>
          {progress.amountLeft != null || progress.endMonth ? (
            <View
              style={{
                flexDirection: 'row',
                gap: t.spacing.s3,
                paddingTop: t.spacing.s3,
                borderTopWidth: 1,
                borderTopColor: t.colors.border,
              }}
            >
              {progress.amountLeft != null ? (
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="caption" tone="secondary">
                    Still to pay
                  </Text>
                  <Text variant="headline">{money(progress.amountLeft)}</Text>
                </View>
              ) : null}
              {progress.monthsLeft != null ? (
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="caption" tone="secondary">
                    EMIs left
                  </Text>
                  <Text variant="headline">{String(progress.monthsLeft)}</Text>
                </View>
              ) : null}
              {progress.endMonth ? (
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="caption" tone="secondary">
                    Last EMI
                  </Text>
                  <Text variant="headline">{monthLabel(progress.endMonth, 'short')}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {!o.active ? <StatusPill label="Paused: no reminders or matching" tone="warning" icon="pause" /> : null}
        </Card>

        {problems.map((p) => (
          <ProblemCard key={p.id} inst={p} txns={txns} dispute={disputeFor(p)} />
        ))}

        {payoff ? (
          <>
            <SectionHeader title="Pay it off sooner" />
            <Card>
              {payoff.interestLeft ? (
                <ListRow
                  title="Interest still to pay"
                  icon="trending-up"
                  iconColor={t.colors.warning}
                  right={<Amount paise={payoff.interestLeft} />}
                />
              ) : null}
              {o.principal != null && o.ratePct != null ? (
                <>
                  <TextField
                    label="Prepay now (₹)"
                    value={prepay}
                    onChangeText={setPrepay}
                    keyboardType="decimal-pad"
                    placeholder="20,000"
                  />
                  {saving ? (
                    <Text tone="success">
                      {saving.monthsSaved > 0 || saving.interestSaved > 0
                        ? `Saves ${privacy ? 'some' : formatINR(saving.interestSaved)} interest and finishes ${saving.monthsSaved} ${saving.monthsSaved === 1 ? 'month' : 'months'} early (if the lender keeps the EMI the same).`
                        : 'That covers the whole loan.'}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text variant="footnote" tone="tertiary">
                  Add the loan amount and rate (Edit) to see interest left and prepayment savings.
                </Text>
              )}
            </Card>
          </>
        ) : null}

        <SectionHeader title="Payment history" />
        <Card style={{ gap: 0 }}>
          {history.length ? (
            history.map((x) => (
              <ListRow
                key={x.id}
                icon="checkmark-circle"
                iconColor={t.colors.success}
                title={`${formatDate(x.date)}${x.time ? ` at ${x.time}` : ''}`}
                subtitle={[PAY_METHOD_LABELS[x.payMethod] ?? x.payMethod, x.reference ? `ref ${x.reference}` : null]
                  .filter(Boolean)
                  .join(' · ')}
                right={<Amount paise={x.amount} variant="callout" />}
                onPress={() => router.push({ pathname: '/txn/[id]', params: { id: x.id } })}
                chevron
                accessibilityLabel={`Paid ${privacy ? 'amount hidden' : formatINR(x.amount)} on ${formatDate(x.date)}`}
              />
            ))
          ) : (
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3, paddingVertical: t.spacing.s2 }}
            >
              <Icon name="hourglass-outline" size={20} tone="tertiary" />
              <Text tone="secondary" style={{ flex: 1 }}>
                No payments matched yet. They show up here when the bank message arrives.
              </Text>
            </View>
          )}
        </Card>

        <SectionHeader title="Schedule" />
        <Card style={{ gap: 0 }}>
          {shown.map((i) => {
            const s = STATUS[i.status];
            return (
              <View
                key={i.id}
                accessible
                accessibilityLabel={`${formatDate(i.dueDate)}, ${s.label}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3, minHeight: 52 }}
              >
                <Icon
                  name={
                    i.status === 'paid'
                      ? 'checkmark-circle'
                      : i.status === 'missed' || i.status === 'double_debited'
                        ? 'alert-circle'
                        : 'ellipse-outline'
                  }
                  size={20}
                  tone={s.tone === 'default' ? 'tertiary' : s.tone}
                />
                <View style={{ flex: 1 }}>
                  <Text variant="callout">{formatDate(i.dueDate)}</Text>
                  {i.note || i.paidTxnIds.length ? (
                    <Text variant="footnote" tone="secondary">
                      {i.note ??
                        `Matched ${i.paidTxnIds.length === 1 ? '1 payment' : `${i.paidTxnIds.length} payments`}`}
                    </Text>
                  ) : null}
                </View>
                <StatusPill label={s.label} tone={PILL[s.tone]} />
              </View>
            );
          })}
        </Card>

        <Button
          label={o.active ? 'Pause (loan closed or on hold)' : 'Resume'}
          kind="secondary"
          onPress={() => void act(() => setObligationActive(appCtx(), o.id, !o.active))}
        />
      </Screen>
    </>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
