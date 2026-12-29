/* A turn stepped but not yet on the campaign server stays on this phone: a look at another page – the sequence of play – without a
   connection must not set the table back a turn. */
const key = (battleId: string) => `roster.turn:${battleId}`;

export function keptTurn(battleId: string): number | null {
  try {
    return Number(localStorage.getItem(key(battleId))) || null;
  } catch {
    return null;
  }
}

export function keepTurn(battleId: string, turn: number): void {
  try {
    localStorage.setItem(key(battleId), String(turn));
  } catch {
    // no storage: the turn stays as long as the page does
  }
}

/** The server has this turn: nothing to keep, unless it was stepped again since. */
export function turnSent(battleId: string, turn: number): void {
  try {
    if (keptTurn(battleId) === turn) localStorage.removeItem(key(battleId));
  } catch {
    // no storage: nothing was kept
  }
}
