/**
 * Command pattern + undo/redo history.
 *
 * Every change to the document goes through `History.execute(command)`.
 * A command knows how to apply itself and how to revert itself; the history
 * only orders them. Commands must be deterministic: `do()` after `undo()`
 * has to restore exactly the same state, because redo replays `do()`.
 *
 * Gestures that emit many small changes (dragging, nudging, slider scrubs)
 * open a transaction so the whole gesture becomes one undo step.
 */

export interface Command {
  /** Shown in the UI ("Undo Move", "Redo Delete 3 elements"). */
  readonly label: string;
  do(): void;
  undo(): void;
  /**
   * Optional: absorb a command that directly follows this one inside the same
   * transaction (e.g. successive moves of the same selection). Return true if
   * `next` was folded into `this`; `next.do()` has already been applied.
   */
  merge?(next: Command): boolean;
}

/** Runs a list of commands as one; undoes them in reverse order. */
export class CompositeCommand implements Command {
  constructor(
    readonly label: string,
    readonly commands: Command[],
  ) {}

  do(): void {
    for (const c of this.commands) c.do();
  }

  undo(): void {
    for (let i = this.commands.length - 1; i >= 0; i--) this.commands[i]!.undo();
  }
}

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}

type Listener = (state: HistoryState) => void;

interface Transaction {
  label: string;
  commands: Command[];
  depth: number;
}

export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  private txn: Transaction | null = null;
  private listeners = new Set<Listener>();

  constructor(private readonly limit = 200) {}

  /** Apply a command and record it. */
  execute(command: Command): void {
    command.do();

    if (this.txn) {
      const last = this.txn.commands.at(-1);
      if (!last?.merge?.(command)) this.txn.commands.push(command);
      return;
    }

    this.push(command);
  }

  /**
   * Group every command executed until `commit()` into one undo step.
   * Nested calls are allowed; only the outermost commit closes the group.
   */
  begin(label: string): void {
    if (this.txn) {
      this.txn.depth++;
      return;
    }
    this.txn = { label, commands: [], depth: 1 };
  }

  commit(): void {
    const txn = this.txn;
    if (!txn) throw new Error('History.commit() without begin()');
    if (--txn.depth > 0) return;
    this.txn = null;

    if (txn.commands.length === 0) return;
    this.push(
      txn.commands.length === 1 ? txn.commands[0]! : new CompositeCommand(txn.label, txn.commands),
    );
  }

  /** Abort the open transaction and revert what it already applied. */
  rollback(): void {
    const txn = this.txn;
    if (!txn) throw new Error('History.rollback() without begin()');
    this.txn = null;
    new CompositeCommand(txn.label, txn.commands).undo();
    this.emit();
  }

  /** Run `fn` inside a transaction; rolls back if it throws. */
  transact<T>(label: string, fn: () => T): T {
    this.begin(label);
    try {
      const result = fn();
      this.commit();
      return result;
    } catch (error) {
      if (this.txn) this.rollback();
      throw error;
    }
  }

  get inTransaction(): boolean {
    return this.txn !== null;
  }

  undo(): boolean {
    if (this.txn) return false;
    const command = this.undoStack.pop();
    if (!command) return false;
    command.undo();
    this.redoStack.push(command);
    this.emit();
    return true;
  }

  redo(): boolean {
    if (this.txn) return false;
    const command = this.redoStack.pop();
    if (!command) return false;
    command.do();
    this.undoStack.push(command);
    this.emit();
    return true;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.txn = null;
    this.emit();
  }

  get state(): HistoryState {
    return {
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoLabel: this.undoStack.at(-1)?.label ?? null,
      redoLabel: this.redoStack.at(-1)?.label ?? null,
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private push(command: Command): void {
    this.undoStack.push(command);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
    this.emit();
  }

  private emit(): void {
    const state = this.state;
    for (const listener of this.listeners) listener(state);
  }
}
