/** What a gesture calls, and the entry of a row's menu. `label`: the action's full name (menu, long strip). `short`: at most
    7 characters for the 72 px of a short pull. */
export interface Quick {
  label: string;
  short?: string;
  run: () => void;
}
/** `safe`: what catches a slip – the action's own Undo, its own question, or nothing (then the row asks). */
export interface Gone extends Quick {
  safe: 'undo' | 'asks' | 'none';
}
