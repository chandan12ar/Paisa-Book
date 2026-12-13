import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { BulkBar } from '../../src/features/activity/BulkBar';
import { Fab } from '../../src/ui/components';
import { TAB_BAR_HEIGHT, tabBarClearance } from '../../src/ui/layout';

// iPhone with a home indicator: 34 pt bottom inset.
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return { ...actual, useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) };
});

const cats = [
  { id: 'cat_food', name: 'Food', emoji: '🍔' },
  { id: 'cat_travel', name: 'Travel', emoji: '🚕' },
];

function bottomOf(testID: string): number {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style).bottom as number;
}

describe('select-mode bar on Activity', () => {
  test('sits above the floating tab bar, never behind it', async () => {
    await render(<BulkBar count={1} categories={cats} onMove={jest.fn()} onDelete={jest.fn()} onCancel={jest.fn()} />);
    expect(bottomOf('bulk-bar')).toBeGreaterThanOrEqual(34 + TAB_BAR_HEIGHT);
  });

  test('moves, deletes and cancels', async () => {
    const onMove = jest.fn();
    const onDelete = jest.fn();
    const onCancel = jest.fn();
    await render(<BulkBar count={2} categories={cats} onMove={onMove} onDelete={onDelete} onCancel={onCancel} />);
    expect(screen.getByText('2 selected · move to')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Move to Travel'));
    expect(onMove).toHaveBeenCalledWith('cat_travel');
    await fireEvent.press(screen.getByLabelText('Delete 2 entries'));
    expect(onDelete).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByLabelText('Cancel selecting'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test('with nothing selected, Delete and the categories do nothing but Cancel still works', async () => {
    const onMove = jest.fn();
    const onDelete = jest.fn();
    const onCancel = jest.fn();
    await render(<BulkBar count={0} categories={cats} onMove={onMove} onDelete={onDelete} onCancel={onCancel} />);
    expect(screen.getByText('Tap entries to select them')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Delete'));
    await fireEvent.press(screen.getByLabelText('Move to Food'));
    expect(onDelete).not.toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Cancel selecting'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('add button', () => {
  test('floats above the tab bar', async () => {
    await render(<Fab onPress={jest.fn()} />);
    const style = StyleSheet.flatten(screen.getByLabelText('Add expense').props.style);
    expect(style.bottom).toBeGreaterThanOrEqual(tabBarClearance(34));
  });
});
