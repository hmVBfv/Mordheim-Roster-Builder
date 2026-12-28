/* The warband's file follows the campaign's map. Who holds which district is worked out on the server (server/src/map.ts); prices and
   injuries read the districts of the file, and only the app writes a warband's file (ADR 0016). So when a screen of a warband asks its
   campaign anew – the roster, the aftermath, the house rules, the districts –, what the map says goes into the file, with a line of the
   chronicle and the cause for each district that changed (core followMap). It goes to the server like any other change. */
import * as core from '@mordheim/core';
import { ownerId } from '../account/owner.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { isHeld } from '../db/unsaved.ts';
import { loadGameData } from '../game/gameData.ts';
import { applyEdit, nextStamp, savedFields } from '../roster/useEditor.ts';
import { editableState } from '../roster/view.ts';
import { requestSync, syncNow } from '../sync/runner.ts';
import type { CampaignView, Enrolment } from './api.ts';

/** What a file or the map holds, to compare the two. */
const held = (list: [string, unknown][]) =>
  list
    .filter(([, hold]) => hold === 'foothold' || hold === 'control')
    .map(([id, hold]) => `${id}:${String(hold)}`)
    .sort()
    .join(' ');
const agrees = (rec: StoredWarband, e: Enrolment) =>
  held(Object.entries(rec.state.campaign?.districts ?? {})) === held((e.districts ?? []).map((d) => [d.id, d.hold]));
/** One of this account's, here to be edited: not removed, not waiting for a decision or for room to be stored. */
const mine = (rec: StoredWarband | undefined, v: CampaignView): rec is StoredWarband =>
  !!rec &&
  rec.ownerId === ownerId() &&
  rec.campaignId === v.campaign.id &&
  !rec.removedAt &&
  !rec.conflict &&
  !isHeld(rec.id);

/** Writes the map into the files of this account's warbands in the campaign, where they differ. `v`: an answer of the server, never one
    kept from before: an old map must not undo a newer one. */
export async function followCampaignMap(v: CampaignView, now: () => Date = () => new Date()): Promise<void> {
  const map = v.map;
  if (!map) return;
  const behind = async () => {
    const out: Enrolment[] = [];
    for (const e of v.enrolments) {
      if (e.status !== 'active') continue;
      const rec = await db.warbands.get(e.warbandId);
      if (mine(rec, v) && !agrees(rec, e)) out.push(e);
    }
    return out;
  };
  if (!(await behind()).length) return;
  // another device of the same player may have written it already: its draft first, or the two would meet as a conflict
  await syncNow();
  const todo = await behind();
  if (!todo.length) return;
  const data = await loadGameData();
  let changed = false;
  for (const e of todo)
    await db.transaction('rw', db.warbands, async () => {
      const rec = await db.warbands.get(e.warbandId);
      if (!mine(rec, v)) return;
      const before = editableState(data, rec.state);
      // it counts for the battle the warband is marked after next
      const round = Math.max(Number(before.campaign?.round) || 0, (e.tag?.round ?? 0) + 1);
      const next = applyEdit(data, before, (c) => core.followMap(c, map, e.warbandId, round), undefined, {
        gold: 'keep',
      });
      if (next === before) return;
      await db.warbands.update(rec.id, savedFields(data, next, nextStamp(rec.updatedAt, now())));
      changed = true;
    });
  if (changed) requestSync();
}
