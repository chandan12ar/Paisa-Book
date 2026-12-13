import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { LockGate } from '../../src/features/lock/LockGate';
import { useUiStore } from '../../src/state/ui-store';
import { Amount } from '../../src/ui/components';

jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: jest.fn(async () => 1),
  authenticateAsync: jest.fn(() => new Promise(() => {})), // never resolves: stays locked
}));

describe('Amount', () => {
  beforeEach(() => useUiStore.setState({ privacyMode: false }));

  test('formats Indian style and reads aloud in rupees', async () => {
    await render(<Amount paise={149950} />);
    expect(await screen.findByText('₹1,499.50')).toBeTruthy();
    expect(screen.getByLabelText('1,499 rupees 50 paise')).toBeTruthy();
  });

  test('privacy mode masks the amount', async () => {
    useUiStore.setState({ privacyMode: true });
    await render(<Amount paise={149950} />);
    expect(await screen.findByText('₹••••')).toBeTruthy();
    expect(screen.queryByText('₹1,499.50')).toBeNull();
  });
});

describe('LockGate', () => {
  test('renders the lock screen, not the content, until unlocked', async () => {
    useUiStore.setState({ locked: true });
    await render(
      <LockGate enabled>
        <Text>Secret balance</Text>
      </LockGate>,
    );
    expect(await screen.findByText('Unlock')).toBeTruthy();
    expect(screen.queryByText('Secret balance')).toBeNull();
  });

  test('shows content when the lock is disabled', async () => {
    useUiStore.setState({ locked: true });
    await render(
      <LockGate enabled={false}>
        <Text>Visible</Text>
      </LockGate>,
    );
    expect(await screen.findByText('Visible')).toBeTruthy();
  });
});
