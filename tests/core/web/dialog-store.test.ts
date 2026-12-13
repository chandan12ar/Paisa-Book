import { alertRequest, mainButton, promptRequest, useDialogStore } from '../../../src/state/dialog-store';

describe('in-app dialogs for the web app', () => {
  beforeEach(() => useDialogStore.setState({ queue: [] }));

  it('turns Alert.alert into a dialog, OK when no buttons are given', () => {
    expect(alertRequest('Saved').buttons).toEqual([{ text: 'OK' }]);
    const del = jest.fn();
    const r = alertRequest('Delete entry?', 'You can undo.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: del },
    ]);
    expect(mainButton(r)?.text).toBe('Delete');
  });

  it('runs the chosen button once and closes the dialog', () => {
    const del = jest.fn();
    useDialogStore.getState().push(
      alertRequest('Delete?', undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', onPress: del },
      ]),
    );
    const d = useDialogStore.getState().queue[0]!;
    useDialogStore.getState().answer(d.id, d.buttons[1]!);
    useDialogStore.getState().answer(d.id, d.buttons[1]!);
    expect(del).toHaveBeenCalledTimes(1);
    expect(useDialogStore.getState().queue).toHaveLength(0);
  });

  it('Escape (no button) runs Cancel', () => {
    const cancel = jest.fn();
    useDialogStore
      .getState()
      .push(alertRequest('Leave?', undefined, [{ text: 'Stay', style: 'cancel', onPress: cancel }, { text: 'Leave' }]));
    useDialogStore.getState().answer(useDialogStore.getState().queue[0]!.id, null);
    expect(cancel).toHaveBeenCalled();
  });

  it('turns Alert.prompt into a dialog with a field and hands the typed text to the button', () => {
    const save = jest.fn();
    const r = promptRequest(
      'Monthly budget',
      'How much?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: save },
      ],
      'plain-text',
      '30000',
      'decimal-pad',
    );
    expect(r.input).toEqual({ initial: '30000', keyboard: 'decimal' });
    useDialogStore.getState().push(r);
    const d = useDialogStore.getState().queue[0]!;
    useDialogStore.getState().answer(d.id, mainButton(d), '45000');
    expect(save).toHaveBeenCalledWith('45000');
  });

  it('a bare callback becomes Cancel and OK', () => {
    const cb = jest.fn();
    const r = promptRequest('Name', undefined, cb);
    expect(r.buttons.map((b) => b.text)).toEqual(['Cancel', 'OK']);
    expect(mainButton(r)?.onPress).toBe(cb);
  });

  it('shows one dialog at a time, in order', () => {
    useDialogStore.getState().push(alertRequest('First'));
    useDialogStore.getState().push(alertRequest('Second'));
    const s = useDialogStore.getState();
    expect(s.queue.map((q) => q.title)).toEqual(['First', 'Second']);
    s.answer(s.queue[0]!.id, s.queue[0]!.buttons[0]!);
    expect(useDialogStore.getState().queue[0]!.title).toBe('Second');
  });
});
