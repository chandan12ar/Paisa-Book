import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { getTxn } from '../../data/repos/transactions';
import { TxnForm } from '../../features/txn/TxnForm';
import { useData } from '../../hooks/useData';
import { EmptyState } from '../../ui/components';
import { useTheme } from '../../ui/theme';

export default function EditTxn() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading } = useData((ctx) => getTxn(ctx, id), [id]);
  if (loading && !data) return <View style={{ flex: 1, backgroundColor: t.colors.bg }} />;
  if (!data || data.deletedAt) return <EmptyState icon="search" title="Not found" line="This entry was deleted." />;
  return <TxnForm key={data.id} txn={data} />;
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
