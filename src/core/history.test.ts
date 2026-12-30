import { describe, expect, it, vi } from 'vitest';
import { History, type Command } from './history';

/** Test command: adds `delta` to a shared counter. */
function add(target: { value: number }, delta: number, mergeable = false): Command {
  const cmd: Command & { delta: number } = {
    label: `add ${delta}`,
    delta,
    do: () => {
      target.value += cmd.delta;
    },
    undo: () => {
      target.value -= cmd.delta;
    },
  };
  if (mergeable) {
    cmd.merge = (next) => {
      if (!('delta' in next)) return false;
      cmd.delta += (next as typeof cmd).delta;
      return true;
    };
  }
  return cmd;
}

describe('History', () => {
  it('executes, undoes and redoes', () => {
    const doc = { value: 0 };
    const h = new History();
    h.execute(add(doc, 2));
    h.execute(add(doc, 3));
    expect(doc.value).toBe(5);

    expect(h.undo()).toBe(true);
    expect(doc.value).toBe(2);
    expect(h.redo()).toBe(true);
    expect(doc.value).toBe(5);
  });

  it('returns false when there is nothing to undo or redo', () => {
    const h = new History();
    expect(h.undo()).toBe(false);
    expect(h.redo()).toBe(false);
  });

  it('clears the redo stack when a new command runs', () => {
    const doc = { value: 0 };
    const h = new History();
    h.execute(add(doc, 1));
    h.undo();
    h.execute(add(doc, 10));
    expect(h.state.canRedo).toBe(false);
    expect(doc.value).toBe(10);
  });

  it('groups a transaction into one undo step, undone in reverse order', () => {
    const order: string[] = [];
    const h = new History();
    const step = (name: string): Command => ({
      label: name,
      do: () => order.push(`do ${name}`),
      undo: () => order.push(`undo ${name}`),
    });

    h.transact('Group', () => {
      h.execute(step('a'));
      h.execute(step('b'));
    });
    expect(h.state.undoLabel).toBe('Group');

    order.length = 0;
    h.undo();
    expect(order).toEqual(['undo b', 'undo a']);
    expect(h.state.canUndo).toBe(false);
  });

  it('keeps a single-command transaction as that command', () => {
    const doc = { value: 0 };
    const h = new History();
    h.transact('Gesture', () => h.execute(add(doc, 4)));
    expect(h.state.undoLabel).toBe('add 4');
  });

  it('records nothing for an empty transaction', () => {
    const h = new History();
    h.transact('Nothing', () => undefined);
    expect(h.state.canUndo).toBe(false);
  });

  it('merges successive commands inside a transaction (drag gesture)', () => {
    const doc = { value: 0 };
    const h = new History();
    h.begin('Move');
    h.execute(add(doc, 1, true));
    h.execute(add(doc, 1, true));
    h.execute(add(doc, 1, true));
    h.commit();
    expect(doc.value).toBe(3);

    h.undo();
    expect(doc.value).toBe(0);
    h.redo();
    expect(doc.value).toBe(3);
  });

  it('supports nested transactions; only the outer commit records', () => {
    const doc = { value: 0 };
    const h = new History();
    h.begin('outer');
    h.execute(add(doc, 1));
    h.begin('inner');
    h.execute(add(doc, 2));
    h.commit();
    expect(h.state.canUndo).toBe(false);
    h.commit();
    expect(h.state.undoLabel).toBe('outer');
    h.undo();
    expect(doc.value).toBe(0);
  });

  it('rolls back a transaction that throws', () => {
    const doc = { value: 0 };
    const h = new History();
    expect(() =>
      h.transact('Broken', () => {
        h.execute(add(doc, 5));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(doc.value).toBe(0);
    expect(h.state.canUndo).toBe(false);
    expect(h.inTransaction).toBe(false);
  });

  it('refuses undo while a transaction is open', () => {
    const doc = { value: 0 };
    const h = new History();
    h.execute(add(doc, 1));
    h.begin('drag');
    expect(h.undo()).toBe(false);
    h.commit();
  });

  it('drops the oldest steps past the limit', () => {
    const doc = { value: 0 };
    const h = new History(3);
    for (let i = 0; i < 5; i++) h.execute(add(doc, 1));
    let undone = 0;
    while (h.undo()) undone++;
    expect(undone).toBe(3);
    expect(doc.value).toBe(2);
  });

  it('notifies subscribers with the new state', () => {
    const doc = { value: 0 };
    const h = new History();
    const listener = vi.fn();
    const unsubscribe = h.subscribe(listener);
    h.execute(add(doc, 1));
    expect(listener).toHaveBeenLastCalledWith({
      canUndo: true,
      canRedo: false,
      undoLabel: 'add 1',
      redoLabel: null,
    });
    unsubscribe();
    h.undo();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
