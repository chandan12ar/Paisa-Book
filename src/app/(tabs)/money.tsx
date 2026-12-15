import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Keyboard, Pressable, Switch, View } from 'react-native';

import { endOfMonth } from '../../core/budget/safe-to-spend';
import { formatDateShort, monthLabel, todayIST } from '../../core/dates';
import { formatINR, MASKED_AMOUNT, parseAmountToPaise, spokenINR } from '../../core/money';
import { incomeThisMonth, moneyOverview, type MoneyPerson } from '../../core/money-overview';
import { appCtx } from '../../data/app-ctx';
import {
  addGoalPayment,
  addIncomeSource,
  addLendPayment,
  deleteIncomeSource,
  deleteLend,
  listBudgets,
  listGoals,
  listIncomeSources,
  listLends,
  setBudget,
  settleLend,
} from '../../data/repos/money';
import { listInstalments, listObligations } from '../../data/repos/obligations';
import { getJson, setJson, SETTING_KEYS } from '../../data/repos/settings';
import { listTxns, spendPolicy } from '../../data/repos/transactions';
import { withTransaction } from '../../data/tx';
import { ordinal } from '../../features/emi/labels';
import { addIncome } from '../../features/money/addIncome';
import { askAmount } from '../../features/money/askAmount';
import { askText } from '../../features/money/askText';
import { PersonRow } from '../../features/money/PersonRow';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import {
  Amount,
  Button,
  Card,
  Eyebrow,
  ListRow,
  ProgressBar,
  Screen,
  SectionHeader,
  StatRow,
  StatTile,
  Text,
  TextField,
} from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

const OPEN_INSTALMENTS = ['upcoming', 'due', 'missed'] as const;

function act(fn: () => Promise<unknown>, ok: string) {
  fn()
    .then(() => {
      notifyDataChanged();
      showToast(ok);
    })
    .catch((e: unknown) => {
      safeLog('money action', String(e));
      showToast('That did not save. Try again.');
    });
}

/** Rows in one card with hairlines between them. */
function Rows({ children }: { children: ReactNode[] }) {
  const t = useTheme();
  const list = children.filter(Boolean);
  return (
    <Card style={{ gap: 0, paddingVertical: t.spacing.s1 }}>
      {list.map((c, i) => (
        <View
          key={i}
          style={i < list.length - 1 ? { borderBottomWidth: 1, borderBottomColor: t.colors.border } : undefined}
        >
          {c}
        </View>
      ))}
    </Card>
  );
}

/** Money (CLAUDE.md §11): who owes whom, income this month, EMIs, savings goals, budget and payday. */
export default function Money() {
  const t = useTheme();
  const today = todayIST();
  const privacy = useUiStore((s) => s.privacyMode);
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  const spoken = (p: number) => (privacy ? 'hidden' : spokenINR(p));

  const { data } = useData(async (ctx) => {
    const day = todayIST();
    const from = `${day.slice(0, 7)}-01`;
    const to = endOfMonth(day);
    const [budgets, sources, lends, goals, savingsGoal, obligations, insts, txns] = await Promise.all([
      listBudgets(ctx),
      listIncomeSources(ctx),
      listLends(ctx),
      listGoals(ctx),
      getJson<number>(ctx.db, SETTING_KEYS.monthlySavingsGoal, 0),
      listObligations(ctx),
      listInstalments(ctx, { from, to, statuses: [...OPEN_INSTALMENTS] }),
      listTxns(ctx, { from, to, kinds: ['income'] }),
    ]);
    const active = new Map(obligations.map((o) => [o.id, o]));
    const dueThisMonth = insts
      .filter((i) => active.has(i.obligationId))
      .reduce((s, i) => s + (i.amount ?? active.get(i.obligationId)!.amount ?? 0), 0);
    return {
      budget: budgets.find((b) => b.month === 'default') ?? null,
      sources,
      lends,
      goals,
      savingsGoal,
      emis: { count: obligations.length, dueThisMonth },
      txns,
    };
  }, []);

  const [fromText, setFromText] = useState('');
  const [amountText, setAmountText] = useState('');
  const [countEmis, setCountEmis] = useState(spendPolicy.countEmis);

  if (!data) return <Screen title="Money">{null}</Screen>;

  const ov = moneyOverview(data.lends, today);
  const income = incomeThisMonth(data.txns, today);
  const owedToYou = ov.people.filter((p) => p.direction === 'out');
  const youOweList = ov.people.filter((p) => p.direction === 'in');
  const goals = data.goals.filter((g) => !g.archived);
  const budgetAmount = data.budget?.amount ?? 0;
  const rollover = data.budget?.rollover ?? false;

  const addIncomeNow = () => {
    const p = parseAmountToPaise(amountText);
    if (p == null || p <= 0) return Alert.alert('Enter an amount', 'For example 50000 or 1,250.50');
    Keyboard.dismiss();
    act(
      async () => {
        await addIncome(appCtx(), { from: fromText, amount: p, date: today });
        setFromText('');
        setAmountText('');
      },
      privacy ? 'Income added' : `Added ${formatINR(p)}`,
    );
  };

  const openLend = (p: MoneyPerson) => {
    const out = p.direction === 'out';
    const repay = () =>
      askAmount(
        out ? `How much did ${p.person} pay?` : `How much did you pay ${p.person}?`,
        privacy ? 'Enter the amount.' : `${formatINR(p.outstanding)} is left.`,
        (amt) =>
          act(
            () => withTransaction(appCtx(), () => addLendPayment(appCtx(), p.id, Math.min(amt, p.outstanding), today)),
            amt >= p.outstanding ? 'Settled' : 'Payment saved',
          ),
      );
    const settle = () =>
      settleLend(appCtx(), p.id, true, today)
        .then(() => {
          notifyDataChanged();
          showToast('Marked as settled', {
            label: 'Undo',
            onPress: () =>
              void settleLend(appCtx(), p.id, false, today)
                .then(notifyDataChanged)
                .catch((e: unknown) => safeLog('unsettle', String(e))),
          });
        })
        .catch((e: unknown) => {
          safeLog('settle', String(e));
          showToast('That did not save. Try again.');
        });
    Alert.alert(p.person, privacy ? undefined : `${formatINR(p.outstanding)} left`, [
      { text: 'Cancel', style: 'cancel' },
      { text: out ? 'Got some back' : 'Paid some back', onPress: repay },
      { text: 'All settled', onPress: () => void settle() },
    ]);
  };

  const removeLend = (p: MoneyPerson) =>
    Alert.alert(`Delete ${p.person}?`, 'The entry and its repayments go.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => act(() => deleteLend(appCtx(), p.id), 'Deleted') },
    ]);

  const editBudget = () =>
    askAmount(
      'Monthly budget',
      'Spend at most this each month.',
      (p) => act(() => setBudget(appCtx(), 'default', p, rollover), 'Budget saved'),
      budgetAmount
        ? [
            {
              text: 'No budget',
              onPress: () => act(() => setBudget(appCtx(), 'default', 0, rollover), 'Budget removed'),
            },
          ]
        : [],
      budgetAmount ? String(budgetAmount / 100) : '',
    );

  const editSavings = () =>
    askAmount(
      'Savings each month',
      'Safe to spend keeps this aside.',
      (p) => act(() => setJson(appCtx().db, SETTING_KEYS.monthlySavingsGoal, p), 'Savings saved'),
      data.savingsGoal
        ? [
            {
              text: 'None',
              onPress: () => act(() => setJson(appCtx().db, SETTING_KEYS.monthlySavingsGoal, 0), 'Savings removed'),
            },
          ]
        : [],
      data.savingsGoal ? String(data.savingsGoal / 100) : '',
    );

  const addPayday = () =>
    askText('Add payday', 'Name, like Salary.', (name) =>
      askText(
        `${name}: which day?`,
        'Day of the month it usually arrives (1 to 31).',
        (dayText) => {
          const day = Number(dayText);
          if (!Number.isInteger(day) || day < 1 || day > 31)
            return Alert.alert('Pick a day', 'Use a number from 1 to 31.');
          act(() => addIncomeSource(appCtx(), { name, expectedDay: day, amount: null }), 'Payday added');
        },
        { keyboardType: 'number-pad', saveLabel: 'Add' },
      ),
    );

  const personSection = (title: string, list: MoneyPerson[], showAdd: boolean) =>
    list.length ? (
      <View style={{ gap: t.spacing.s2 }}>
        <SectionHeader
          title={title}
          action={showAdd ? { label: 'Add', onPress: () => router.push('/money/lend') } : undefined}
        />
        {list.map((p) => (
          <PersonRow key={p.id} p={p} privacy={privacy} onPress={() => openLend(p)} onDelete={() => removeLend(p)} />
        ))}
      </View>
    ) : null;

  return (
    <Screen title="Money">
      <StatRow>
        <StatTile
          label="You'll get"
          accent={t.colors.gold}
          value={money(ov.youGet)}
          tone="warning"
          accessibilityLabel={`You'll get ${spoken(ov.youGet)}`}
        />
        <StatTile
          label="You owe"
          accent={t.colors.primary}
          value={money(ov.youOwe)}
          tone="accent"
          accessibilityLabel={`You owe ${spoken(ov.youOwe)}`}
        />
        <StatTile
          label="Overdue"
          accent={t.colors.danger}
          value={money(ov.overdue)}
          sub={ov.overdueCount ? `${ov.overdueCount} late` : undefined}
          tone="danger"
          accessibilityLabel={`Overdue ${spoken(ov.overdue)}${ov.overdueCount ? `, ${ov.overdueCount} late` : ''}`}
        />
      </StatRow>

      <Card style={{ gap: t.spacing.s3 }}>
        <Eyebrow
          right={
            <Text variant="caption" tone="tertiary">
              {monthLabel(today.slice(0, 7), 'short')}
            </Text>
          }
        >
          Income this month
        </Eyebrow>
        <Amount paise={income.total} variant="largeTitle" direction={income.total ? 'credit' : 'neutral'} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.spacing.s2 }}>
          <View style={{ flex: 3 }}>
            <TextField label="From" value={fromText} onChangeText={setFromText} placeholder="Salary" maxLength={60} />
          </View>
          <View style={{ flex: 2 }}>
            <TextField
              label="Amount"
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              placeholder="50000"
              returnKeyType="done"
              onSubmitEditing={addIncomeNow}
            />
          </View>
          <Button label="Add" onPress={addIncomeNow} accessibilityHint="Adds this as income received today" />
        </View>
        {income.entries.length ? (
          <View style={{ gap: 0 }}>
            {income.entries.slice(0, 6).map((e, i) => (
              <View
                key={e.id}
                accessible
                accessibilityLabel={`${e.name}, ${spoken(e.amount)}, ${formatDateShort(e.date)}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: t.spacing.s3,
                  minHeight: 44,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: t.colors.border,
                }}
              >
                <Icon name="arrow-down-circle" size={20} tone="success" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="callout" numberOfLines={1}>
                    {e.name}
                  </Text>
                </View>
                <Text variant="caption" tone="tertiary">
                  {formatDateShort(e.date)}
                </Text>
                <Text variant="callout" tone="success" style={{ fontVariant: ['tabular-nums'], fontWeight: '600' }}>
                  {money(e.amount)}
                </Text>
              </View>
            ))}
            {income.entries.length > 6 ? (
              <Text variant="caption" tone="tertiary">{`+${income.entries.length - 6} more`}</Text>
            ) : null}
          </View>
        ) : null}
      </Card>

      {ov.people.length ? (
        <>
          {personSection('Owed to you', owedToYou, true)}
          {personSection('You owe', youOweList, owedToYou.length === 0)}
          {ov.settledCount ? <Text variant="caption" tone="tertiary">{`${ov.settledCount} settled`}</Text> : null}
        </>
      ) : (
        <View style={{ gap: t.spacing.s2 }}>
          <SectionHeader
            title="Lent and borrowed"
            action={{ label: 'Add', onPress: () => router.push('/money/lend') }}
          />
          <Rows>
            {[
              <ListRow
                key="add"
                title="All square"
                subtitle={ov.settledCount ? `${ov.settledCount} settled` : 'No one owes anyone'}
                icon="people"
                iconColor={t.colors.series[2]}
                chevron
                accessibilityLabel="All square. Add money lent or borrowed"
                onPress={() => router.push('/money/lend')}
              />,
            ]}
          </Rows>
        </View>
      )}

      <Rows>
        {[
          <ListRow
            key="emis"
            title="EMIs and bills"
            subtitle={data.emis.count ? `${data.emis.count} active` : 'None yet'}
            icon="receipt"
            iconColor={t.colors.series[0]}
            chevron
            accessibilityLabel={`EMIs and bills. ${data.emis.count} active${
              data.emis.dueThisMonth ? `, ${spoken(data.emis.dueThisMonth)} due this month` : ''
            }`}
            onPress={() => router.push('/emis')}
            right={
              data.emis.dueThisMonth ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
                    {money(data.emis.dueThisMonth)}
                  </Text>
                  <Text variant="caption" tone="tertiary">
                    due this month
                  </Text>
                </View>
              ) : undefined
            }
          />,
        ]}
      </Rows>

      <View style={{ gap: t.spacing.s2 }}>
        <SectionHeader title="Savings goals" action={{ label: 'Add', onPress: () => router.push('/money/goal') }} />
        {goals.length === 0 ? (
          <Rows>
            {[
              <ListRow
                key="add"
                title="Add a goal"
                icon="flag"
                iconColor={t.colors.series[5]}
                chevron
                onPress={() => router.push('/money/goal')}
              />,
            ]}
          </Rows>
        ) : (
          <Card style={{ gap: t.spacing.s3 }}>
            {goals.map((g, i) => {
              const done = g.saved >= g.target;
              const pct = g.target > 0 ? Math.round((g.saved / g.target) * 100) : 0;
              return (
                <Pressable
                  key={g.id}
                  disabled={done}
                  onPress={() =>
                    askAmount(`Add to ${g.name}`, 'How much did you put aside?', (p) =>
                      act(() => addGoalPayment(appCtx(), g.id, p, today), 'Saved'),
                    )
                  }
                  accessibilityRole={done ? undefined : 'button'}
                  accessibilityLabel={`${g.name}. ${done ? 'Reached' : `${pct} percent`}${
                    privacy ? '' : `, ${spokenINR(g.saved)} of ${spokenINR(g.target)}`
                  }`}
                  accessibilityHint={done ? undefined : 'Add money to this goal'}
                  style={({ pressed }) => ({
                    gap: t.spacing.s2,
                    paddingTop: i ? t.spacing.s3 : 0,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: t.colors.border,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: t.spacing.s2 }}>
                    <Text variant="callout" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                      {g.name}
                    </Text>
                    <Text
                      variant="footnote"
                      tone={done ? 'success' : 'secondary'}
                      style={{ fontVariant: ['tabular-nums'] }}
                    >
                      {done ? 'Reached' : privacy ? `${pct}%` : `${formatINR(g.saved)} of ${formatINR(g.target)}`}
                    </Text>
                  </View>
                  <ProgressBar
                    value={g.target > 0 ? g.saved / g.target : 0}
                    color={done ? t.colors.success : t.colors.series[5]}
                    label={`${g.name}: ${pct} percent saved`}
                  />
                </Pressable>
              );
            })}
          </Card>
        )}
      </View>

      <View style={{ gap: t.spacing.s2, marginTop: t.spacing.s4 }}>
        <Eyebrow>Settings</Eyebrow>
        <Rows>
          {[
            <ListRow
              key="budget"
              title="Monthly budget"
              icon="wallet"
              iconColor={t.colors.series[6]}
              chevron
              accessibilityLabel={`Monthly budget, ${budgetAmount ? spoken(budgetAmount) : 'not set'}. Edit`}
              onPress={editBudget}
              right={
                <Text variant="callout" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                  {budgetAmount ? money(budgetAmount) : 'Not set'}
                </Text>
              }
            />,
            <ListRow
              key="savings"
              title="Savings each month"
              icon="shield-checkmark"
              iconColor={t.colors.series[2]}
              chevron
              accessibilityLabel={`Savings each month, ${data.savingsGoal ? spoken(data.savingsGoal) : 'not set'}. Edit`}
              onPress={editSavings}
              right={
                <Text variant="callout" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                  {data.savingsGoal ? money(data.savingsGoal) : 'Not set'}
                </Text>
              }
            />,
            <ListRow
              key="rollover"
              title="Carry over unspent"
              icon="repeat"
              iconColor={t.colors.series[6]}
              right={
                <Switch
                  value={rollover}
                  onValueChange={(v) =>
                    act(() => setBudget(appCtx(), 'default', budgetAmount, v), v ? 'Carry-over on' : 'Carry-over off')
                  }
                  accessibilityLabel="Carry over unspent budget"
                />
              }
            />,
            <ListRow
              key="emis"
              title="Count EMIs as spending"
              icon="card"
              iconColor={t.colors.series[0]}
              right={
                <Switch
                  value={countEmis}
                  onValueChange={(v) => {
                    setCountEmis(v);
                    spendPolicy.countEmis = v;
                    act(
                      () => setJson(appCtx().db, SETTING_KEYS.countEmisAsSpend, v),
                      v ? 'EMIs now count as spending' : 'EMIs no longer count as spending',
                    );
                  }}
                  accessibilityLabel="Count EMIs as spending"
                />
              }
            />,
            ...data.sources.map((s) => (
              <ListRow
                key={s.id}
                title={s.name}
                subtitle={s.expectedDay ? `Payday · ${ordinal(s.expectedDay)}` : 'Payday'}
                icon="cash"
                iconColor={t.colors.series[5]}
                accessibilityLabel={`Payday ${s.name}${s.expectedDay ? `, around the ${ordinal(s.expectedDay)}` : ''}. Remove`}
                onPress={() =>
                  Alert.alert(`Remove ${s.name}?`, undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Remove',
                      style: 'destructive',
                      onPress: () => act(() => deleteIncomeSource(appCtx(), s.id), 'Removed'),
                    },
                  ])
                }
                right={<Icon name="trash-outline" size={18} tone="tertiary" />}
              />
            )),
            <ListRow
              key="add-payday"
              title="Add payday"
              icon="add"
              iconColor={t.colors.series[5]}
              chevron
              onPress={addPayday}
            />,
          ]}
        </Rows>
      </View>

      {/* Room to scroll above the floating tab bar. */}
      <View style={{ height: t.spacing.s10 }} />
    </Screen>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
