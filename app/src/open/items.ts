/* What waits for a player in a campaign (phase 4b3a; concept.md 4.6 "Aufgaben"):
   a question asked of them, a closed battle to mark in the aftermath or to
   debrief, an
   interlude to write, an advance to roll, a warband to enter; for a leader,
   the round to move on. Pure: the screens hand in what they have (the
   campaign's view, the questions, the player's own warbands on this device)
   and get the lines for "Open for you". No explanation list here – a change
   that lacks its words says so in the aftermath itself and blocks nothing. */
import { captiveLossText } from '@mordheim/core';
import { battleTitle } from '../battle/api.ts';
import { captiveLines, captivesIn, isLoss } from '../battle/captives.ts';
import { roundName, type CampaignView } from '../campaign/api.ts';
import type { StoredWarband } from '../db/db.ts';
import { debriefSkipped } from '../debrief/skip.ts';
import { debriefOf, isSealed, type Note } from '../notes/api.ts';
import { openFor, type Question } from '../questions/api.ts';

export interface OpenItem {
  key: string;
  campaignId: string;
  campaign: string;
  to: string;
  title: string;
  detail: string;
  chip: string;
}

/** The closed battles one of the user's warbands fought and has not marked yet – not those of the history, played before the app (4a5). */
export function openAftermaths(
  view: CampaignView,
  me: string,
): { battleId: string; warbandId: string; label: string }[] {
  const mine = view.enrolments.filter((e) => e.playerId === me && e.status === 'active');
  return (view.battles ?? [])
    .filter((b) => b.status === 'closed' && !b.takenOver)
    .flatMap((b) =>
      mine
        .filter((e) => (b.warbandIds ?? []).includes(e.warbandId) && !(b.marked ?? []).includes(e.warbandId))
        .map((e) => ({ battleId: b.id, warbandId: e.warbandId, label: `${battleTitle(b)} · ${e.name || e.wbName}` })),
    );
}

/** The closed battles one of the user's warbands fought that the user has said nothing about in a debrief (C4) and not skipped – not
    those of the history. */
export function openDebriefs(
  view: CampaignView,
  me: string,
  notes: readonly Note[],
  skipped: (battleId: string, warbandId: string) => boolean = debriefSkipped,
): { battleId: string; warbandId: string; label: string }[] {
  const mine = view.enrolments.filter((e) => e.playerId === me && e.status === 'active');
  const said = new Set(
    notes.flatMap((n) => (!isSealed(n) && n.authorId === me && debriefOf(n) ? [`${n.battleId}:${n.warbandId}`] : [])),
  );
  return (view.battles ?? [])
    .filter((b) => b.status === 'closed' && !b.takenOver)
    .flatMap((b) =>
      mine
        .filter(
          (e) =>
            (b.warbandIds ?? []).includes(e.warbandId) &&
            !said.has(`${b.id}:${e.warbandId}`) &&
            !skipped(b.id, e.warbandId),
        )
        .map((e) => ({ battleId: b.id, warbandId: e.warbandId, label: `${battleTitle(b)} · ${e.name || e.wbName}` })),
    );
}

/** The battles being fought that one of the user's warbands is in, with no version confirmed for it yet (not those of the history). */
export function openConfirmations(
  view: CampaignView,
  me: string,
): { battleId: string; warbandId: string; label: string }[] {
  const mine = view.enrolments.filter((e) => e.playerId === me && e.status === 'active');
  return (view.battles ?? [])
    .filter((b) => b.status === 'open' && !b.takenOver)
    .flatMap((b) =>
      mine
        .filter((e) => (b.warbandIds ?? []).includes(e.warbandId) && !(b.confirmed ?? []).includes(e.warbandId))
        .map((e) => ({ battleId: b.id, warbandId: e.warbandId, label: `${battleTitle(b)} · ${e.name || e.wbName}` })),
    );
}

const gist = (text: string, max = 90) => {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

/** The interlude after the campaign's latest round, when the warband has played it and nothing is written yet. */
function interludes(
  view: CampaignView,
  me: string,
  local: readonly Pick<StoredWarband, 'id' | 'name' | 'state'>[],
): OpenItem[] {
  const round = view.campaign.round;
  if (round < 1) return [];
  const mine = view.enrolments.filter((e) => e.playerId === me && e.status === 'active');
  return mine.flatMap((e) => {
    const rec = local.find((w) => w.id === e.warbandId);
    if (!rec) return [];
    const st = rec.state as { campaign?: { round?: unknown }; story?: { interludes?: Record<string, unknown> } };
    const played = Number(st.campaign?.round) || 0;
    const text = st.story?.interludes?.[String(round)];
    if (played < round || (typeof text === 'string' && text.trim())) return [];
    return [
      {
        key: `interlude:${e.warbandId}:${round}`,
        campaignId: view.campaign.id,
        campaign: view.campaign.name,
        to: `/warbands/${e.warbandId}/story`,
        title: `Interlude ${round}`,
        detail: e.name || e.wbName || rec.name,
        chip: 'to write',
      },
    ];
  });
}

type Line = Omit<OpenItem, 'campaignId' | 'campaign'>;

/** The captives of the battles that wait for this player: somebody we hold and have not decided about, what is asked for one of ours, and
    what was settled but is not in our book yet. Only warbands on this device: the book is theirs. */
function captives(
  view: CampaignView,
  me: string,
  local: readonly Pick<StoredWarband, 'id' | 'name' | 'state'>[],
): Line[] {
  const all = captivesIn(view);
  if (!all.length) return [];
  const mine = view.enrolments.filter((e) => e.playerId === me && e.status === 'active');
  return mine.flatMap((e) => {
    const rec = local.find((w) => w.id === e.warbandId);
    if (!rec) return [];
    return captiveLines(all, e.warbandId, rec.state).flatMap(({ c, ours, step, key }): Line[] => {
      const { deal } = c;
      const line = (title: string, detail: string, chip: string) => [
        {
          key: `captive:${key}:${step}`,
          to: ours ? `/warbands/${e.warbandId}` : `/warbands/${e.warbandId}/aftermath/${c.battleId}`,
          title,
          detail,
          chip,
        },
      ];
      if (step === 'decide' || (step === 'book' && !ours))
        return line(
          `Captive: ${c.name} (${c.warband})`,
          `held by ${c.captor}`,
          step === 'book' ? 'to book' : 'to decide',
        );
      if (step === 'answer')
        return line(
          deal?.kind === 'ransom'
            ? `Ransom for ${c.name}: ${deal.gold} gc`
            : `${c.name} in exchange for ${deal?.swap?.name}`,
          `asked by ${c.captor}`,
          'to answer',
        );
      if (step === 'book' && deal)
        return isLoss(deal)
          ? line(`${c.name}: never returned`, captiveLossText(deal.kind, c.captor), 'to book')
          : line(`${c.name} is free`, `held by ${c.captor}`, 'to book');
      return [];
    });
  });
}

/** A member with no warband in the campaign, waiting ones counted: entering one is their next step. */
function toEnter(view: CampaignView, me: string): Line[] {
  if (view.enrolments.some((e) => e.playerId === me)) return [];
  return [
    {
      key: `enter:${view.campaign.id}`,
      to: `/campaign/${view.campaign.id}#enter-warband`,
      title: `Enter a warband · ${view.campaign.name}`,
      detail: 'none of yours takes part yet',
      chip: 'to enter',
    },
  ];
}

/** For a leader, once every warband of the next round's battles is marked: the campaign can move on. */
function toMoveOn(view: CampaignView): Line[] {
  if (view.role !== 'leader') return [];
  const next = view.campaign.round + 1;
  const battles = (view.battles ?? []).filter((b) => b.round === next && !b.takenOver);
  const fought = battles.flatMap((b) => (b.warbandIds ?? []).map((w) => (b.marked ?? []).includes(w)));
  if (!fought.length || !fought.every(Boolean) || battles.some((b) => b.status !== 'closed')) return [];
  return [
    {
      key: `move:${view.campaign.id}:${next}`,
      to: `/campaign/${view.campaign.id}/manage#next-round`,
      title: `All marked · Move on to ${roundName(next)}`,
      detail: `every warband of round ${next} is marked`,
      chip: 'to move on',
    },
  ];
}

/** One line for each of the player's warbands here with an advance to roll (`ready`: their ids, worked out with the rules). */
function advances(view: CampaignView, me: string, ready: ReadonlySet<string>): Line[] {
  return view.enrolments
    .filter((e) => e.playerId === me && e.status === 'active' && ready.has(e.warbandId))
    .map((e) => ({
      key: `advance:${e.warbandId}`,
      to: `/warbands/${e.warbandId}`,
      title: 'Advance ready',
      detail: e.name || e.wbName,
      chip: 'to roll',
    }));
}

/** Every line "Open for you" has for this campaign, in the order they are likely to matter. */
export function openItems(
  view: CampaignView,
  me: string,
  questions: readonly Question[],
  local: readonly Pick<StoredWarband, 'id' | 'name' | 'state'>[],
  ready: ReadonlySet<string> = new Set(),
  // null while they are not known: no debrief is asked for that may have been given
  notes: readonly Note[] | null = null,
): OpenItem[] {
  if (view.role === 'viewer') return [];
  const base = { campaignId: view.campaign.id, campaign: view.campaign.name };
  const asked = openFor([...questions], me).map((q): OpenItem => ({
    ...base,
    key: `question:${q.id}`,
    to: `/campaign/${view.campaign.id}/questions`,
    title: `Question from ${q.askedByName}`,
    detail: gist(q.text),
    chip: 'to answer',
  }));
  const confirms = openConfirmations(view, me).map((o): OpenItem => ({
    ...base,
    key: `confirm:${o.battleId}:${o.warbandId}`,
    to: `/campaign/${view.campaign.id}/battles/${o.battleId}`,
    title: 'Confirm your version',
    detail: o.label,
    chip: 'to confirm',
  }));
  const marks = openAftermaths(view, me).map((o): OpenItem => ({
    ...base,
    key: `aftermath:${o.battleId}:${o.warbandId}`,
    to: `/warbands/${o.warbandId}/aftermath/${o.battleId}`,
    title: 'Aftermath',
    detail: o.label,
    chip: 'to mark',
  }));
  const debriefs = (notes ? openDebriefs(view, me, notes) : []).map((o): OpenItem => ({
    ...base,
    key: `debrief:${o.battleId}:${o.warbandId}`,
    to: `/campaign/${view.campaign.id}/battles/${o.battleId}?debrief=${o.warbandId}`,
    title: `Debrief · ${o.label}`,
    detail: 'Four taps for the chronicle',
    chip: 'Debrief',
  }));
  const more = (lines: Line[]) => lines.map((l): OpenItem => ({ ...base, ...l }));
  return [
    ...asked,
    ...confirms,
    ...marks,
    ...debriefs,
    ...more(captives(view, me, local)),
    ...more(toMoveOn(view)),
    ...more(advances(view, me, ready)),
    ...interludes(view, me, local),
    ...more(toEnter(view, me)),
  ];
}
