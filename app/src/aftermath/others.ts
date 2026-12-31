/* What the other players have rolled for the casualties we caused: our save holds them as they were at the end of the battle, so when the
   step is opened the battle is read anew, and each other warband with it. Without a connection they stay as they were. */
import { rolledValue, type GameData, type WarbandState } from '@mordheim/core';
import { useEffect, useState } from 'react';
import { getBattle, type BattleView, type CasualtyPayload } from '../battle/api.ts';
import { readWarband } from '../campaign/api.ts';
import { readSave } from '../sync/engine.ts';
import { useWarbandRecord } from '../sync/local.ts';
import { inBackground } from '../ui/attempt.tsx';
import { localBattle } from './takeover.ts';
import type { CasualtyView } from './view.ts';

type Rolled = Pick<CasualtyView, 'result' | 'roll' | 'meaning'>;

/** The protocol's casualties we caused and did not suffer, in the order the battle was taken over. */
const caused = (view: BattleView, wid: string): CasualtyPayload[] =>
  view.entries.flatMap((e) => {
    if (e.kind !== 'casualty') return [];
    const c = e.payload;
    const ours = !!c.attacker && !c.attacker.env && c.attacker.warbandId === wid;
    return ours && c.victim.warbandId !== wid ? [c] : [];
  });

/** What their save says of one of our casualties, once rolled. */
function rolledOf(s: WarbandState, battleId: string, c: CasualtyPayload): Rolled | null {
  const local = localBattle(s, battleId);
  if (!local) return null;
  const theirs = (s.campaign?.casualties ?? []).filter((x) => x.battleId === local.id && x.victim.uid === c.victim.uid);
  const hit = theirs.length > 1 ? theirs.find((x) => x.victim.name === c.victim.name) : theirs[0];
  if (!hit || hit.result === 'pending') return null;
  return { result: hit.result, roll: rolledValue(hit), meaning: hit.detail || '' };
}

/** The rows of the others, with what their players have rolled since. */
export function useTheirResults(data: GameData, all: CasualtyView[], battleId: string, wid: string): CasualtyView[] {
  const cid = useWarbandRecord(wid)?.campaignId;
  const rows = all.filter((c) => !c.ours);
  // by the place in the list, which is the order of the protocol
  const [rolled, setRolled] = useState<(Rolled | null)[]>([]);
  const waiting = rows.some((c) => c.result === 'pending');
  useEffect(() => {
    if (!cid || !waiting) return;
    let live = true;
    inBackground(
      (async () => {
        const view = await getBattle(cid, battleId).catch(() => null);
        if (!view) return;
        const theirs = caused(view, wid);
        const saves = new Map<string, WarbandState | null>();
        for (const id of new Set(theirs.map((c) => c.victim.warbandId!))) {
          const read = await readWarband(cid, id).catch(() => null);
          saves.set(id, read ? readSave(data, read.draft?.data ?? read.head.data) : null);
        }
        const out = theirs.map((c) => {
          const s = saves.get(c.victim.warbandId!);
          return s ? rolledOf(s, battleId, c) : null;
        });
        if (live) setRolled(out);
      })(),
    );
    return () => {
      live = false;
    };
  }, [cid, battleId, wid, waiting, data]);
  return rows.map((c, i) => (c.result === 'pending' && rolled[i] ? { ...c, ...rolled[i] } : c));
}
