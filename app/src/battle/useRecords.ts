/* What the files of the warbands that fought a closed battle say (concept.md 4.10): the lines of "At a glance", and what there is for its
   chapter in the players' own words (C5). Made on the device from what every member reads – open mechanics, and what the players wrote for
   all. The last made stays for a table without a connection. A warband that cannot be read would leave counts short, so then nothing new is
   made. */
import { battleFacts, castOf, explanationOf, profiled, storyOf } from '@mordheim/core';
import type { WarbandState } from '@mordheim/core';
import { useEffect, useState } from 'react';
import { asker, ownKey } from '../account/owner.ts';
import { getCampaign, readVersion, readWarband } from '../campaign/api.ts';
import { db } from '../db/db.ts';
import { loadGameData } from '../game/gameData.ts';
import { inBackground } from '../ui/attempt.tsx';
import type { BattleView } from './api.ts';

/** What one warband has for the chapter. */
export interface Written {
  warbandId: string;
  /** Changes after the battle with neither a cause nor a word of the player. */
  missing: number;
  interlude: boolean;
  /** Its warriors in the battle, and how many of them have a profile. */
  warriors: number;
  profiles: number;
}
export interface Records {
  lines: string[];
  /** Absent in what was kept before C5. */
  written?: Written[];
}

async function make(cid: string, view: BattleView): Promise<Records> {
  const [{ readSave }, data, { factsInput }, campaign] = await Promise.all([
    import('../sync/engine.ts'),
    loadGameData(),
    import('./factsInput.ts'),
    getCampaign(cid),
  ]);
  const { round } = view.battle;
  const read = await Promise.all(
    view.participants.map(async ({ warbandId }) => {
      const w = await readWarband(cid, warbandId);
      const mark = view.marks?.[warbandId];
      const then = !mark ? null : mark.rev === w.head.rev ? w.head.data : await readVersion(cid, warbandId, mark.rev);
      const now = readSave(data, w.head.data);
      const marked = then ? readSave(data, then) : null;
      // what a player wrote since the last version lies in the draft
      const latest = (w.draft && readSave(data, w.draft.data)) ?? now;
      const changes = (mark && w.tags.find((t) => t.id === mark.tagId)?.changes) ?? [];
      const story = latest && storyOf(latest);
      const told = latest ? profiled(latest) : new Set();
      const stood: WarbandState | null = marked ?? now;
      const cast = stood ? castOf(data, stood, round) : [];
      const written: Written = {
        warbandId,
        missing: changes.filter((c) => c.unexplained && !explanationOf(story?.explain, c).text).length,
        interlude: !!story?.interludes[String(round)]?.trim(),
        warriors: cast.length,
        profiles: cast.filter((r) => told.has(r.uid)).length,
      };
      return { warbandId, files: { now, marked }, written };
    }),
  );
  const files = Object.fromEntries(read.map((r) => [r.warbandId, r.files]));
  return { lines: battleFacts(factsInput(data, campaign, view, files)), written: read.map((r) => r.written) };
}

/** null while the battle is open, and until something is made or found on the device. */
export function useRecords(cid: string, view: BattleView, active: boolean): Records | null {
  const bid = view.battle.id;
  const [records, setRecords] = useState<Records | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const rest = `${cid}:${bid}`;
    const who = asker();
    let fresh = false;
    inBackground(
      db.meta.get(ownKey('facts:', rest)).then((kept) => {
        if (!live || fresh || !kept) return;
        // kept before C5: the lines alone
        setRecords(Array.isArray(kept.value) ? { lines: kept.value as string[] } : (kept.value as Records));
      }),
    );
    inBackground(
      make(cid, view).then(
        async (made) => {
          fresh = true;
          if (live) setRecords(made);
          await who.keep('facts:', rest, made);
        },
        // without a connection, or with a warband that cannot be read: what was made last stays
        () => undefined,
      ),
    );
    return () => {
      live = false;
    };
  }, [cid, bid, view, active]);
  return records;
}
