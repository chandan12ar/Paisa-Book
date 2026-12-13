import { render, screen } from '@testing-library/react-native';

import { BarList } from '../../src/features/insights/charts';
import { cleanPrefs, useUiStore } from '../../src/state/ui-store';

describe('Insights bars', () => {
  test('label every bar with its value, and hide amounts in privacy mode', async () => {
    useUiStore.setState({ privacyMode: false });
    const items = [{ key: 'a', label: 'Food', value: 120000, note: '3 entries' }];
    await render(<BarList items={items} />);
    expect(await screen.findByText('₹1,200')).toBeTruthy();
    expect(screen.getByLabelText(/Food, 1,200 rupees/)).toBeTruthy();
    useUiStore.setState({ privacyMode: true });
    await render(<BarList items={items} />);
    expect(await screen.findByText('₹••••')).toBeTruthy();
  });
});

describe('saved display prefs', () => {
  test('ignore unknown values', () => {
    expect(cleanPrefs({ themePref: 'neon', privacyMode: 'yes', lockEnabled: false })).toEqual({ lockEnabled: false });
    expect(cleanPrefs(null)).toEqual({});
  });
});
