import type { PackState } from './types';

/** Every state can also move to "closing", so dismissal is always safe. */
const NEXT: Record<PackState, readonly PackState[]> = {
  hidden: ['entering'],
  entering: ['idle', 'closing'],
  idle: ['anticipating', 'closing'],
  anticipating: ['tearing', 'closing'],
  tearing: ['revealing', 'closing'],
  revealing: ['revealed', 'closing'],
  revealed: ['resetting', 'closing'],
  resetting: ['entering', 'closing'],
  closing: ['hidden'],
};

export class StateMachine {
  private current: PackState = 'hidden';

  constructor(private readonly onChange: (state: PackState) => void) {}

  get state(): PackState {
    return this.current;
  }

  /** Returns false, and changes nothing, when the move is not allowed. */
  go(to: PackState): boolean {
    if (!NEXT[this.current].includes(to)) return false;
    this.current = to;
    this.onChange(to);
    return true;
  }
}
