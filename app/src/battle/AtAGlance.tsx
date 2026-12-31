/* What the records say of a closed battle (concept.md 4.10): the lines the AI pack carries, for every member – open mechanics, nothing of
   it hidden. Made on the device from the campaign, the battle and the warbands that fought; the last lines made stay for a table without a
   connection. A warband that cannot be read would leave counts short, so then nothing new is made. */
import { battleFacts } from '@mordheim/core';
import { useEffect, useState } from 'react';
import { asker, ownKey } from '../account/owner.ts';
import { getCampaign, readVersion, readWarband } from '../campaign/api.ts';
import { db } from '../db/db.ts';
import { loadGameData } from '../game/gameData.ts';
import ui from '../ui/ui.module.css';
import { inBackground } from '../ui/attempt.tsx';
import type { BattleView } from './api.ts';
import styles from './Battle.module.css';

async function factsOf(cid: string, view: BattleView): Promise<string[]> {
  const [{ readSave }, data, { factsInput }, campaign] = await Promise.all([
    import('../sync/engine.ts'),
    loadGameData(),
    import('./factsInput.ts'),
    getCampaign(cid),
  ]);
  const files = await Promise.all(
    view.participants.map(async (p) => {
      const w = await readWarband(cid, p.warbandId);
      const mark = view.marks?.[p.warbandId];
      const marked = !mark
        ? null
        : mark.rev === w.head.rev
          ? w.head.data
          : await readVersion(cid, p.warbandId, mark.rev);
      return [
        p.warbandId,
        { now: readSave(data, w.head.data), marked: marked ? readSave(data, marked) : null },
      ] as const;
    }),
  );
  return battleFacts(factsInput(data, campaign, view, Object.fromEntries(files)));
}

export function AtAGlance({ cid, view }: { cid: string; view: BattleView }) {
  const bid = view.battle.id;
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    const rest = `${cid}:${bid}`;
    const who = asker();
    let fresh = false;
    inBackground(
      db.meta.get(ownKey('facts:', rest)).then((kept) => {
        if (live && !fresh && kept) setLines(kept.value as string[]);
      }),
    );
    inBackground(
      factsOf(cid, view).then(
        async (made) => {
          fresh = true;
          if (live) setLines(made);
          await who.keep('facts:', rest, made);
        },
        // without a connection, or with a warband that cannot be read: what was made last stays
        () => undefined,
      ),
    );
    return () => {
      live = false;
    };
  }, [cid, bid, view]);
  if (!lines.length) return null;
  return (
    <section className={ui.card} aria-labelledby="b-glance">
      <h2 id="b-glance">At a glance</h2>
      <ul className={styles.glance}>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  );
}
