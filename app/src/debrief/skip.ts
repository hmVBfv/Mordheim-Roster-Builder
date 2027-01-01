/* "Skip" in the debrief (C4): remembered on this device, per battle and warband. A file of its own: "Open for you" reads it on the first
   load, which the sheet and its rules are not part of. */
const key = (battleId: string, warbandId: string) => `debrief-skip:${battleId}:${warbandId}`;
export const debriefSkipped = (battleId: string, warbandId: string): boolean =>
  localStorage.getItem(key(battleId, warbandId)) !== null;
export const skipDebrief = (battleId: string, warbandId: string): void =>
  localStorage.setItem(key(battleId, warbandId), '1');
