/* "Story material" of one's own warband (concept.md 4.10): what a player hands to whoever writes of it, without being a leader. Made on the
   device from what it has and what the server gives this player anyway, so there is no endpoint for it. Of the notes only what everybody
   reads by now goes in: nothing sealed, nothing of the leaders. Without a connection it is made from what the device saw last, and says so.
   Kept apart from React so it can be tested. */
import * as core from '@mordheim/core';
import type { GameData, LifeMark, MaterialInput, WarbandState } from '@mordheim/core';
import { battleTitle, cachedBattle, getBattle } from '../battle/api.ts';
import { cachedCampaign, getCampaign, readWarband } from '../campaign/api.ts';
import type { StoredWarband } from '../db/db.ts';
import { debriefs } from '../debrief/answers.ts';
import { cachedNotes, debriefOf, getNotes, type Note } from '../notes/api.ts';
import { publicNote, toldNote } from '../pack/common.ts';
import { marksOf } from './lifeSources.ts';
import { peopleOf, PROFILE_FIELDS } from './people.ts';

type FromCampaign = Pick<MaterialInput, 'campaign' | 'debriefs' | 'notes'> & { marks: LifeMark[]; stale: boolean };

/** What the campaign knows of this warband. `stale`: something of it is as the device saw it last, or missing. */
async function fromCampaign(cid: string, warbandId: string): Promise<FromCampaign> {
  let stale = false;
  const orKept = async <T>(ask: Promise<T>, kept: () => Promise<T | null>): Promise<T | null> => {
    try {
      return await ask;
    } catch {
      stale = true;
      return kept();
    }
  };
  const [view, all, read] = await Promise.all([
    orKept(getCampaign(cid), () => cachedCampaign(cid)),
    orKept<{ notes: Note[] }>(getNotes(cid), () => cachedNotes(cid)),
    orKept(readWarband(cid, warbandId), () => Promise.resolve(null)),
  ]);
  const notes = (all?.notes ?? []).filter(publicNote).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const battles = [...(view?.battles ?? [])].sort(
    (a, b) => a.round - b.round || a.createdAt.localeCompare(b.createdAt),
  );
  const isOwn = (n: (typeof notes)[number]) => debriefOf(n) !== null && n.warbandId === warbandId;
  const said: MaterialInput['debriefs'] = [];
  for (const b of battles) {
    const answers = notes.filter((n) => n.battleId === b.id && isOwn(n));
    if (!answers.length) continue;
    // the turn of a moment stands with the protocol entry it was picked from
    const entries = answers.some((n) => n.protocolEntryId)
      ? ((await orKept(getBattle(cid, b.id), () => cachedBattle(b.id)))?.entries ?? [])
      : [];
    said.push({ battle: battleTitle(b), answers: debriefs(notes, b.id, entries).get(warbandId) ?? [] });
  }
  const place = new Map(battles.map((b, i) => [b.id, { i, name: `Battle ${b.round}` }]));
  const at = (n: (typeof notes)[number]) => place.get(n.battleId ?? '')?.i ?? Infinity;
  return {
    campaign: view?.campaign.name ?? '',
    marks: marksOf(read?.tags ?? []),
    debriefs: said,
    notes: notes
      .filter((n) => !isOwn(n) && n.mentions.some((m) => m.warbandId === warbandId))
      .sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)))
      .map((n) => ({ with: [], ...toldNote(n), where: place.get(n.battleId ?? '')?.name ?? '' })),
    stale,
  };
}

/** The file's text. `stale`: made without (all of) what the campaign knows. */
export async function storyMaterialOf(
  data: GameData,
  rec: Pick<StoredWarband, 'id' | 'name' | 'wbName' | 'campaignId'>,
  state: WarbandState,
): Promise<{ text: string; stale: boolean }> {
  const c: FromCampaign = rec.campaignId
    ? await fromCampaign(rec.campaignId, rec.id)
    : { campaign: '', debriefs: [], notes: [], marks: [], stale: false };
  const cast = core.castOf(data, state, null);
  const now = core.stageTotals(core.ctxOf(data, state));
  const text = core.storyMaterial({
    name: rec.name,
    type: rec.wbName,
    campaign: c.campaign,
    round: Number(state.campaign?.round) || 0,
    now,
    leader: core.leaderName(data, state),
    // both names of a warrior stand in his profile
    cast: cast.map((r) => ({ ...r, canon: undefined })),
    // the notes stand once, in a part of their own, and not with everybody they name
    lives: cast.map((r) => ({
      uid: r.uid,
      name: r.name,
      life: core.lifeOf(data, state, { uid: r.uid, marks: c.marks }),
    })),
    fallen: core.obituaries(data, state),
    debriefs: c.debriefs,
    notes: c.notes,
    profiles: peopleOf(data, state).flatMap((p) => {
      const fields = [
        ...PROFILE_FIELDS.map((f) => ({
          label: f.label,
          text: String(p.profile[f.key as keyof typeof p.profile] ?? ''),
        })),
        { label: 'Faction', text: p.profile.faction ?? '' },
      ].filter((f) => f.text.trim());
      return fields.length ? [{ name: p.name, fields }] : [];
    }),
  });
  return { text, stale: c.stale };
}
