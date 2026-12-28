/* Abundance of Wyrdstone (K7; https://mordheim-map.com/campaign-rules, Point of Interest): the winner of a battle in one of the rich
   districts gains 1D3 shards more – whoever holds the district, a hard-fought one too. A D3 is a D6 halved and rounded up. What was rolled is
   kept in the round's record (ADR 0032), one entry a battle, and can be taken back. */
import type { WarbandState } from '../state/types.ts';
import type { Ctx } from '../rules/context.ts';
import { districtBattles } from '../rules/districts.ts';
import { houseRules } from '../state/house.ts';
import { logEvent } from '../warband/log.ts';
import { update } from '../warband/update.ts';
import { postbattleOn, postbattleState, type PostBattleState, type Rolled } from './postbattle.ts';

/** Shards rolled for a battle won in a rich district. `find`: its entry in the round's `finds`. */
export interface WinShards {
  battle: number;
  district: string;
  rolled: Rolled;
  shards: number;
  find: number;
}
const recorded = (rec: PostBattleState): WinShards[] => (rec.winShards as WinShards[] | undefined) ?? [];

/** What a D3 comes to, thrown with a D6. */
export const d3Of = (d6: number): number => Math.ceil(d6 / 2);

export interface WinShardsLine {
  battle: number;
  district: string;
  name: string;
  /** What was rolled, null as long as it was not. */
  taken: { rolled: Rolled; shards: number } | null;
}

/** The battles of the round the warband rolls shards for, or has. Without district benefits only what was rolled before is left. */
export function winShardsDue(ctx: Ctx, round: number): WinShardsLine[] {
  const done = recorded(postbattleState(ctx, round));
  const on = houseRules(ctx.s).districtBenefits;
  return districtBattles(ctx, round).flatMap(({ id, district, won }) => {
    const was = done.find((x) => x.battle === id);
    const due = on && won && district.effects.some((e) => e.gives === 'winShards');
    if (!was && !due) return [];
    const taken = was ? { rolled: was.rolled, shards: was.shards } : null;
    return [{ battle: id, district: district.id, name: district.name, taken }];
  });
}

/** Puts the shards of a won battle into the stash and records the roll. Nothing due, rolled already or no proper die: the state stays. */
export function recordWinShards(ctx: Ctx, round: number, battle: number, rolled: Rolled): WarbandState {
  const line = winShardsDue(ctx, round).find((x) => x.battle === battle && !x.taken);
  const [die, ...more] = rolled.value;
  if (!line || more.length || !Number.isInteger(die) || die! < 1 || die! > 6) return ctx.s;
  const shards = d3Of(die!);
  return update(ctx, (d, c) => {
    const rec = postbattleOn(d, c, round);
    const text = `Won at ${line.name}, rich in wyrdstone: ${shards} shard${shards === 1 ? '' : 's'} more.`;
    const find = (rec.finds ?? []).reduce((n, f) => Math.max(n, f.id), 0) + 1;
    d.stash = d.stash ?? { wyrd: 0, gold: null, items: [] };
    d.stash.wyrd = (Number(d.stash.wyrd) || 0) + shards;
    rec.finds = [
      ...(rec.finds ?? []),
      { id: find, kind: 'wyrd', source: `district:${line.district}`, amount: shards, text },
    ];
    rec.winShards = [
      ...recorded(rec),
      { battle, district: line.district, rolled: { ...rolled, value: [die!] }, shards, find } satisfies WinShards,
    ];
    logEvent(d, 'explore', text, { round });
  });
}

/** Takes the shards of a won battle back. Where they are no longer all in the stash, the state stays. */
export function clearWinShards(ctx: Ctx, round: number, battle: number): WarbandState {
  const was = recorded(postbattleState(ctx, round)).find((x) => x.battle === battle);
  if (!was || (Number(ctx.s.stash?.wyrd) || 0) < was.shards) return ctx.s;
  return update(ctx, (d, c) => {
    const rec = postbattleOn(d, c, round);
    d.stash!.wyrd = (Number(d.stash!.wyrd) || 0) - was.shards;
    rec.finds = (rec.finds ?? []).filter((f) => f.id !== was.find);
    rec.winShards = recorded(rec).filter((x) => x.battle !== battle);
  });
}
