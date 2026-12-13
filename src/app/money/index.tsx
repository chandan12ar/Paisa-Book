import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';

import { todayIST } from '../../core/dates';
import { dayLabel } from '../../core/format';
import { formatINR, parseAmountToPaise, spokenINR } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import {
  addGoalPayment,
  addIncomeSource,
  addLendPayment,
  deleteIncomeSource,
  listBudgets,
  listGoals,
  listIncomeSources,
  listLends,
  setBudget,
  settleLend,
} from '../../data/repos/money';
import { getJson, setJson, SETTING_KEYS } from '../../data/repos/settings';
import { spendPolicy } from '../../data/repos/transactions';
import { withTransaction } from '../../data/tx';
import { goalPerMonth, lendLeft, lendStatus, lendSummary } from '../../features/money/model';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import {
  Amount,
  Button,
  Card,
  Chip,
  EmptyState,
  ProgressBar,
  Screen,
  SectionHeader,
  Text,
  TextField,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';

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

function askAmount(title: string, message: string, onAmount: (paise: number) => void) {
  Alert.prompt(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Save',
        onPress: (v?: string) => {
          const p = parseAmountToPaise(v ?? '');
          if (p == null || p <= 0) {
            Alert.alert('Enter an amount', 'For example 500 or 1,250.50');
            return;
          }
          onAmount(p);
        },
      },
    ],
    'plain-text',
    '',
    'decimal-pad',
  );
}

/** Money (CLAUDE.md §11): budget, payday, lent and borrowed, savings goals. */
export default function Money() {
  const t = useTheme();
  const today = todayIST();
  const privacy = useUiStore((s) => s.privacyMode);
  const { data } = useData(async (ctx) => {
    const [budgets, sources, lends, goals, savingsGoal] = await Promise.all([
      listBudgets(ctx),
      listIncomeSources(ctx),
      listLends(ctx),
      listGoals(ctx),
      getJson<number>(ctx.db, SETTING_KEYS.monthlySavingsGoal, 0),
    ]);
    return { budget: budgets.find((b) => b.month === 'default') ?? null, sources, lends, goals, savingsGoal };
  }, []);
  const [budgetText, setBudgetText] = useState<string | null>(null);
  const [saveText, setSaveText] = useState<string | null>(null);
  const [rollover, setRollover] = useState<boolean | null>(null);
  const [payName, setPayName] = useState('');
  const [countEmis, setCountEmis] = useState(spendPolicy.countEmis);
  const [payDay, setPayDay] = useState('');

  if (!data) return <Screen>{null}</Screen>;
  const budgetShown = budgetText ?? (data.budget ? String(data.budget.amount / 100) : '');
  const savingsShown = saveText ?? (data.savingsGoal ? String(data.savingsGoal / 100) : '');
  const rollShown = rollover ?? data.budget?.rollover ?? false;
  const sum = lendSummary(data.lends, today);
  const openLends = data.lends
    .filter((l) => lendStatus(l, today) !== 'settled')
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  const settledCount = data.lends.length - openLends.length;
  const goals = data.goals.filter((g) => !g.archived);

  const saveBudget = () => {
    const amount = budgetShown.trim() ? parseAmountToPaise(budgetShown) : 0;
    const savings = savingsShown.trim() ? parseAmountToPaise(savingsShown) : 0;
    if (amount == null || savings == null) return Alert.alert('Check the amounts', 'Use numbers like 25000.');
    act(async () => {
      await setBudget(appCtx(), 'default', amount, rollShown);
      await setJson(appCtx().db, SETTING_KEYS.monthlySavingsGoal, savings);
      setBudgetText(null);
      setSaveText(null);
      setRollover(null);
    }, 'Budget saved');
  };

  const addPayday = () => {
    const day = Number(payDay);
    if (!payName.trim() || !Number.isInteger(day) || day < 1 || day > 31)
      return Alert.alert('Name and day', 'Give it a name and the day of the month it usually arrives (1 to 31).');
    act(async () => {
      await addIncomeSource(appCtx(), { name: payName, expectedDay: day, amount: null });
      setPayName('');
      setPayDay('');
    }, 'Payday added');
  };

  return (
    <Screen>
      <SectionHeader title="Monthly budget" />
      <Card>
        <TextField
          label="Spend at most each month"
          value={budgetShown}
          onChangeText={setBudgetText}
          keyboardType="decimal-pad"
          placeholder="25000"
          hint="Leave empty for no budget. Home shows what is left."
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <View style={{ flex: 1, paddingRight: t.spacing.s3 }}>
            <Text variant="body">Carry over what I save</Text>
            <Text variant="footnote" tone="secondary">
              Unspent budget moves to next month. Overspending never does.
            </Text>
          </View>
          <Switch
            value={rollShown}
            onValueChange={(v) => {
              setRollover(v);
              // With a budget already set, the switch saves straight away like every other switch.
              if (data.budget)
                act(
                  () => setBudget(appCtx(), 'default', data.budget!.amount, v),
                  v ? 'Carry-over on' : 'Carry-over off',
                );
            }}
            accessibilityLabel="Carry over what I save"
          />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <View style={{ flex: 1, paddingRight: t.spacing.s3 }}>
            <Text variant="body">Count EMIs as spending</Text>
            <Text variant="footnote" tone="secondary">
              Off: EMIs show in the EMIs tab and Plan, not in category spending.
            </Text>
          </View>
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
        </View>
        <TextField
          label="Put aside for savings each month"
          value={savingsShown}
          onChangeText={setSaveText}
          keyboardType="decimal-pad"
          placeholder="5000"
          hint="Safe to spend keeps this aside."
        />
        <Button label="Save budget" onPress={saveBudget} />
      </Card>

      <SectionHeader title="Payday" />
      <Card>
        <Text variant="footnote" tone="secondary">
          Safe to spend and EMI shortfall alerts count the days to your next payday.
        </Text>
        {data.sources.map((s) => (
          <View
            key={s.id}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}
          >
            <Text variant="body">{`${s.name} · around the ${s.expectedDay ?? '?'}${['st', 'nd', 'rd'][((s.expectedDay ?? 0) % 10) - 1] && ![11, 12, 13].includes(s.expectedDay ?? 0) ? ['st', 'nd', 'rd'][((s.expectedDay ?? 0) % 10) - 1] : 'th'}`}</Text>
            <Pressable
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
              accessibilityRole="button"
              accessibilityLabel={`Remove payday ${s.name}`}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text variant="subhead" tone="danger">
                Remove
              </Text>
            </Pressable>
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
          <View style={{ flex: 2 }}>
            <TextField label="Name" value={payName} onChangeText={setPayName} placeholder="Salary" />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="Day"
              value={payDay}
              onChangeText={setPayDay}
              keyboardType="number-pad"
              placeholder="1"
              maxLength={2}
            />
          </View>
        </View>
        <Button label="Add payday" kind="secondary" onPress={addPayday} />
      </Card>

      <SectionHeader title="Lent and borrowed" action={{ label: 'Add', onPress: () => router.push('/money/lend') }} />
      {data.lends.length === 0 ? (
        <EmptyState
          emoji="🤝"
          title="No one owes anyone"
          line="Track money you lend friends or borrow, with part payments."
          primary={{ label: 'Add one', onPress: () => router.push('/money/lend') }}
        />
      ) : (
        <Card>
          <View style={{ flexDirection: 'row', gap: t.spacing.s4 }}>
            <View style={{ flex: 1 }}>
              <Text variant="footnote" tone="secondary">
                Others owe you
              </Text>
              <Amount paise={sum.owedToYou} variant="title2" direction={sum.owedToYou ? 'credit' : 'neutral'} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="footnote" tone="secondary">
                You owe
              </Text>
              <Amount paise={sum.youOwe} variant="title2" />
            </View>
          </View>
          {openLends.map((l) => {
            const st = lendStatus(l, today);
            const left = lendLeft(l);
            return (
              <View
                key={l.id}
                style={{ gap: t.spacing.s2, paddingTop: t.spacing.s3, borderTopWidth: 1, borderColor: t.colors.border }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="callout" style={{ fontWeight: '600' }}>
                      {l.direction === 'out' ? `${l.person} owes you` : `You owe ${l.person}`}
                    </Text>
                    <Text variant="footnote" tone={st === 'overdue' ? 'danger' : 'secondary'}>
                      {st === 'overdue'
                        ? `Overdue since ${dayLabel(l.dueDate!)}`
                        : l.dueDate
                          ? `Due ${dayLabel(l.dueDate)}`
                          : `Since ${dayLabel(l.date)}`}
                      {l.repaid ? ` · ${privacy ? 'part paid' : `${formatINR(l.repaid)} paid back`}` : ''}
                    </Text>
                  </View>
                  <Amount paise={left} variant="callout" />
                </View>
                <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
                  <Chip
                    label={l.direction === 'out' ? 'Got some back' : 'Paid some back'}
                    onPress={() =>
                      askAmount(
                        l.direction === 'out' ? `How much did ${l.person} pay?` : `How much did you pay ${l.person}?`,
                        privacy ? 'Enter the amount.' : `${formatINR(left)} is left.`,
                        (p) =>
                          act(
                            () =>
                              withTransaction(appCtx(), () => addLendPayment(appCtx(), l.id, Math.min(p, left), today)),
                            p >= left ? 'Settled' : 'Payment saved',
                          ),
                      )
                    }
                  />
                  <Chip
                    label="All settled"
                    tone="success"
                    onPress={() =>
                      settleLend(appCtx(), l.id, true, today)
                        .then(() => {
                          notifyDataChanged();
                          showToast('Marked as settled', {
                            label: 'Undo',
                            onPress: () =>
                              void settleLend(appCtx(), l.id, false, today)
                                .then(notifyDataChanged)
                                .catch((e: unknown) => safeLog('unsettle', String(e))),
                          });
                        })
                        .catch((e: unknown) => {
                          safeLog('settle', String(e));
                          showToast('That did not save. Try again.');
                        })
                    }
                  />
                </View>
              </View>
            );
          })}
          {settledCount ? (
            <Text variant="footnote" tone="tertiary">
              {`${settledCount} settled`}
            </Text>
          ) : null}
        </Card>
      )}

      <SectionHeader title="Savings goals" action={{ label: 'Add', onPress: () => router.push('/money/goal') }} />
      {goals.length === 0 ? (
        <EmptyState
          emoji="🎯"
          title="No goals yet"
          line="Saving for a trip, a phone or an emergency fund? Track it here."
          primary={{ label: 'Add a goal', onPress: () => router.push('/money/goal') }}
        />
      ) : (
        <Card>
          {goals.map((g, i) => {
            const pm = goalPerMonth(g.target, g.saved, g.dueDate, today);
            const done = g.saved >= g.target;
            return (
              <View
                key={g.id}
                style={{
                  gap: t.spacing.s2,
                  paddingTop: i ? t.spacing.s3 : 0,
                  borderTopWidth: i ? 1 : 0,
                  borderColor: t.colors.border,
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text variant="callout" style={{ fontWeight: '600' }}>
                    {g.name}
                  </Text>
                  <Text variant="footnote" tone={done ? 'success' : 'secondary'}>
                    {done
                      ? 'Reached'
                      : privacy
                        ? `${Math.round((g.saved / g.target) * 100)}%`
                        : `${formatINR(g.saved)} of ${formatINR(g.target)}`}
                  </Text>
                </View>
                <ProgressBar
                  value={Math.min(1, g.saved / g.target)}
                  color={done ? t.colors.success : undefined}
                  label={`${g.name}: ${Math.round((g.saved / g.target) * 100)} percent saved${privacy ? '' : `, ${spokenINR(g.saved)} of ${spokenINR(g.target)}`}`}
                />
                {pm != null ? (
                  <Text variant="footnote" tone="secondary">
                    {privacy
                      ? `On track needs a monthly amount by ${dayLabel(g.dueDate!)}`
                      : `${formatINR(pm)} a month reaches it by ${dayLabel(g.dueDate!)}`}
                  </Text>
                ) : null}
                {!done ? (
                  <Chip
                    label="Add money"
                    onPress={() =>
                      askAmount(`Add to ${g.name}`, 'How much did you put aside?', (p) =>
                        act(() => addGoalPayment(appCtx(), g.id, p, today), 'Saved'),
                      )
                    }
                  />
                ) : null}
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
