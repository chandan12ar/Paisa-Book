import { webAlert, webPrompt, type BrowserDialogs } from '../../../src/ui/web-dialogs';

function dialogs(answers: { confirm?: boolean[]; prompt?: (string | null)[] } = {}) {
  const shown: string[] = [];
  const confirms = [...(answers.confirm ?? [])];
  const prompts = [...(answers.prompt ?? [])];
  const d: BrowserDialogs = {
    alert: (t) => void shown.push(`alert:${t}`),
    confirm: (t) => {
      shown.push(`confirm:${t}`);
      return confirms.shift() ?? false;
    },
    prompt: (t) => {
      shown.push(`prompt:${t}`);
      return prompts.length ? prompts.shift()! : null;
    },
  };
  return { d, shown };
}

describe('web stand-ins for Alert', () => {
  it('shows a plain notice and runs its only button', () => {
    const { d, shown } = dialogs();
    const ok = jest.fn();
    webAlert(d, 'Saved', 'All done', [{ text: 'OK', onPress: ok }]);
    expect(shown).toEqual(['alert:Saved\n\nAll done']);
    expect(ok).toHaveBeenCalled();
    webAlert(d, 'No buttons');
    expect(shown[1]).toBe('alert:No buttons');
  });

  it('asks before a delete and runs it only on OK', () => {
    const del = jest.fn();
    const cancel = jest.fn();
    const buttons = [
      { text: 'Cancel', style: 'cancel' as const, onPress: cancel },
      { text: 'Delete', style: 'destructive' as const, onPress: del },
    ];
    const yes = dialogs({ confirm: [true] });
    webAlert(yes.d, 'Delete 3 entries?', 'You can undo for a few seconds.', buttons);
    expect(yes.shown[0]).toContain('Press OK to delete.');
    expect(del).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();

    const no = dialogs({ confirm: [false] });
    webAlert(no.d, 'Delete 3 entries?', undefined, buttons);
    expect(del).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('offers several actions in turn and stops at the first OK', () => {
    const a = jest.fn();
    const b = jest.fn();
    const { d } = dialogs({ confirm: [false, true] });
    webAlert(d, 'Which?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Keep both', onPress: a },
      { text: 'Replace', onPress: b },
    ]);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalled();
  });

  it('prompts for a value and gives it to the main button', () => {
    const save = jest.fn();
    const { d } = dialogs({ prompt: ['1,250'] });
    webPrompt(
      d,
      'Amount',
      'How much?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: save },
      ],
      'plain-text',
      '',
    );
    expect(save).toHaveBeenCalledWith('1,250');
  });

  it('cancels a prompt, and offers the extra buttons when left empty', () => {
    const save = jest.fn();
    const income = jest.fn();
    const cancel = jest.fn();
    const buttons = [
      { text: 'Cancel', style: 'cancel' as const, onPress: cancel },
      { text: 'Use my income', onPress: income },
      { text: 'Save', onPress: save },
    ];
    webPrompt(dialogs({ prompt: [null] }).d, 'Money', undefined, buttons);
    expect(cancel).toHaveBeenCalledTimes(1);
    webPrompt(dialogs({ prompt: [''], confirm: [true] }).d, 'Money', undefined, buttons);
    expect(income).toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
