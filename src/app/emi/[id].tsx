import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Share, View } from 'react-native';

import { formatDate, formatDateShort, todayIST } from '../../core/dates';
import { bankNote, lenderNote, type DisputeInput } from '../../core/emi/dispute';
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
  Screen,
  SectionHeader,
  Text,
  TextField,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';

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
        <Text variant="headline" tone="danger">
          {`Taken twice for ${formatDateShort(inst.dueDate)}`}
        </Text>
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
      <Text variant="headline" tone="danger">
        {`No debit seen for ${formatDateShort(inst.dueDate)}`}
      </Text>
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
        <EmptyState emoji="🗂️" title="This EMI was deleted" primary={{ label: 'Back', onPress: () => router.back() }} />
      </Screen>
    );
  }
  if (!data) return <Screen>{null}</Screen>;
  const { o, insts, txns } = data;
  const acc = o.debitAccountId ? accounts.byId.get(o.debitAccountId) : undefined;
  const paidCount = insts.filter((i) => i.status === 'paid' || i.status === 'double_debited').length;
  const payoff = payoffSummary(o, paidCount);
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
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="title2">{o.name}</Text>
            {o.amount != null ? <Amount paise={o.amount} variant="title2" /> : null}
          </View>
          <Text tone="secondary">
            {[`${ordinal(o.dueDay)} of every month`, acc?.label, MANDATE_SHORT[o.mandate], o.lender]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {o.totalInstalments ? <Text tone="secondary">{`${paidCount} of ${o.totalInstalments} paid`}</Text> : null}
          {!o.active ? (
            <Text variant="footnote" tone="warning">
              Paused: no reminders or matching.
            </Text>
          ) : null}
        </Card>

        {problems.map((p) => (
          <ProblemCard key={p.id} inst={p} txns={txns} dispute={disputeFor(p)} />
        ))}

        {payoff ? (
          <>
            <SectionHeader title="What's left" />
            <Card>
              <ListRow title="Still to pay" right={<Amount paise={payoff.outstanding} />} />
              <ListRow title="Months left" right={<Text>{String(payoff.monthsLeft)}</Text>} />
              {payoff.interestLeft ? (
                <ListRow title="Interest still to pay" right={<Amount paise={payoff.interestLeft} />} />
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

        <SectionHeader title="Schedule" />
        <Card>
          {shown.map((i) => {
            const s = STATUS[i.status];
            return (
              <ListRow
                key={i.id}
                title={formatDate(i.dueDate)}
                subtitle={
                  i.note ??
                  (i.paidTxnIds.length
                    ? `Matched ${i.paidTxnIds.length === 1 ? '1 payment' : `${i.paidTxnIds.length} payments`}`
                    : undefined)
                }
                right={<Chip label={s.label} tone={s.tone} selected={s.tone !== 'default'} />}
                accessibilityLabel={`${formatDate(i.dueDate)}, ${s.label}`}
              />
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
