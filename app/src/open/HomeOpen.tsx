/* "Open for you" on Home (phase 4b3a): what waits in every campaign the
   player is part of – questions, aftermaths to mark, interludes to write,
   advances to roll –
   and the copies other players sent. Last seen first (kept per account on
   the device), then from the server; without a connection the last seen
   stays, as it is. */
import * as core from '@mordheim/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useOnAnyCampaign } from '../live/live.ts';
import { cachedCampaign, cachedCampaigns, getCampaign, listCampaigns, type CampaignView } from '../campaign/api.ts';
import { cachedQuestions, getQuestions, type Question } from '../questions/api.ts';
import { Incoming } from '../share/Incoming.tsx';
import { useWarbands } from '../sync/local.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { cachedNotes, getNotes, mergeNotes, type Note } from '../notes/api.ts';
import { openDebriefs, openItems } from './items.ts';
import { OpenList } from './OpenList.tsx';
import { inBackground } from '../ui/attempt.tsx';

interface Loaded {
  view: CampaignView;
  asked: Question[];
  /** The campaign's notes, read only where a debrief may be due; null where they are not known. */
  notes: Note[] | null;
}

/** `newcomer`: in no campaign, as far as is known – never claimed while neither the server nor the device can say. */
async function load(me: string, online: boolean): Promise<{ newcomer: boolean; loaded: Loaded[] }> {
  const known = (online ? await listCampaigns(me).catch(() => null) : null) ?? (await cachedCampaigns(me));
  const list = known ?? [];
  const all = await Promise.all(
    list.map(async (c): Promise<Loaded | null> => {
      const view = (online ? await getCampaign(c.id).catch(() => null) : null) ?? (await cachedCampaign(c.id));
      if (!view) return null;
      if (view.role === 'viewer') return { view, asked: [], notes: null };
      const asked = (online ? await getQuestions(c.id).catch(() => null) : null) ?? (await cachedQuestions(c.id));
      const due = openDebriefs(view, me, []).length > 0;
      const notes = due
        ? ((online ? await getNotes(c.id).catch(() => null) : null) ?? (await cachedNotes(c.id)))
        : null;
      return { view, asked: asked?.questions ?? [], notes: notes?.notes ?? null };
    }),
  );
  return { newcomer: known?.length === 0, loaded: all.filter((x): x is Loaded => x !== null) };
}

/** Which of these warbands have an advance to roll. Home is part of the first load, so the rules are fetched only here, and only where there is
    a warband to ask about. Without them (offline before they were ever fetched) Home goes without "Advance ready". */
function useAdvanceReady(warbands: StoredWarband[]): ReadonlySet<string> {
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const stamp = warbands.map((w) => `${w.id}@${w.updatedAt}`).join(' ');
  useEffect(() => {
    if (!stamp) return;
    let live = true;
    inBackground(
      Promise.all([import('../aftermath/open.ts'), import('../game/gameData.ts').then((m) => m.loadGameData())]).then(
        ([{ advancesNotRolled }, data]) => {
          const due = warbands.filter((w) => advancesNotRolled(core.ctxOf(data, w.state)) > 0);
          if (live) setReady(new Set(due.map((w) => w.id)));
        },
        () => undefined,
      ),
    );
    return () => {
      live = false;
    };
    // the stamp says when they changed; the array is a new one with every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp]);
  return ready;
}

export function HomeOpen({ me }: { me: string }) {
  const local = useWarbands();
  const [{ newcomer, loaded }, setState] = useState<Awaited<ReturnType<typeof load>>>({ newcomer: false, loaded: [] });
  useEffect(() => {
    let live = true;
    inBackground(
      load(me, false).then((r) => {
        if (live) setState(r);
      }),
    );
    void load(me, true).then(
      (r) => {
        if (live) setState(r);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [me]);
  // what is open for you changes when anything in any of your campaigns does
  useOnAnyCampaign(() => {
    void load(me, true).then(setState, () => undefined);
  });
  const entered = loaded.flatMap((l) => l.view.enrolments.filter((e) => e.playerId === me).map((e) => e.warbandId));
  const ready = useAdvanceReady((local ?? []).filter((w) => entered.includes(w.id)));
  // an answer still waiting on this device counts as given
  const waiting = useLiveQuery(
    () => db.outbox.filter((i) => i.userId === me && i.op.startsWith('note.')).toArray(),
    [me],
  );
  const items = loaded.flatMap((l) => {
    const notes =
      l.notes &&
      mergeNotes(
        l.notes,
        (waiting ?? []).filter((i) => i.campaignId === l.view.campaign.id),
        { id: me, displayName: '' },
      );
    return openItems(l.view, me, l.asked, local ?? [], ready, notes);
  });
  return (
    <>
      {items.length > 0 && <OpenList items={items} withCampaign={loaded.length > 1} />}
      <Incoming nothing={items.length === 0} newcomer={newcomer} />
    </>
  );
}
