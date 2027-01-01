/* Every route has its row in the leak-test matrix, every role is turned away
   or let through as the row says, and answers carry only the fields the
   matrix allows – never a hash or a secret (ADR 0011). */
import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ACTIONS, type Action } from '../src/policy.ts';
import { createBattle, putEntry, putProposal } from '../src/battles.ts';
import { confirmEnrolment, createCampaign, enrol, setMember } from '../src/campaigns.ts';
import { putItem as putLibraryItem } from '../src/library.ts';
import { suggestCorrection } from '../src/map.ts';
import { putNote } from '../src/notes.ts';
import { createShare } from '../src/shares.ts';
import { createWarband, warbandById } from '../src/warbands.ts';
import type { LightMyRequestResponse } from 'fastify';
import { COOKIE } from '../src/routes-accounts.ts';
import { bodyOf, openStream } from './stream-client.ts';
import { startAccounts } from './accounts-helpers.ts';
import { putAttachment, storeFile } from '../src/attachments.ts';
import { putPastBattle } from '../src/history.ts';
import { putChapter } from '../src/chapters.ts';
import { putEntry as putBackground } from '../src/background.ts';
import { putNpcWarband } from '../src/npc-warbands.ts';
import { putQuestion } from '../src/questions.ts';
import { releaseScenario, putScenario, type ScenarioInput } from '../src/scenarios.ts';
import { putDraft } from '../src/chapter-drafts.ts';
import { putGroup, putSkill } from '../src/opponents.ts';
import { putPlan } from '../src/plans.ts';
import { putStyle } from '../src/style.ts';
import { reportBug } from '../src/bugs.ts';
import { addReputation, putFaction, putNpc } from '../src/world.ts';
import {
  EXTRA_ROLES,
  MATRIX,
  PNG,
  ROLES,
  SECRET_KEYS,
  SECRET_VALUES,
  type ExtraRole,
  type ProbeContext,
  type Role,
} from './leak-matrix.ts';
import type { CampaignRole } from '../src/campaigns.ts';
import { startServer } from './helpers.ts';

/** Every key and string value of an answer, at any depth. */
function walk(v: unknown, keys: string[] = [], values: string[] = []): { keys: string[]; values: string[] } {
  if (typeof v === 'string') values.push(v);
  else if (Array.isArray(v)) for (const x of v) walk(x, keys, values);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      keys.push(k);
      walk(x, keys, values);
    }
  }
  return { keys, values };
}

/** A warband save as small as the rules read it (an unknown warband type would leave every enrolment unconfirmed). */
const SAVE = { wb: 'merc', name: 'The Probes', models: [], format: 2 };

const DENIED = ['sign_in', 'forbidden'];

/** Routes that change something and need no audit entry, with the reason. Anything else that writes must log (#200). */
const NOT_AUDITED: Record<string, string> = {
  'POST /api/v1/auth/login':
    'a sign-in is recorded in the sign-in log (login_attempts), with the device and the reason',
  'POST /api/v1/auth/logout': "ends the caller's own session; nothing else changes",
  'POST /api/v1/auth/totp': 'the second step of a sign-in, recorded in the sign-in log',
  'POST /api/v1/account/totp/setup':
    'draws a secret that is not active until the code is confirmed (that step is logged)',
  'POST /api/v1/invites/check': 'only reads whether a register link is good',
  'POST /api/v1/shares/peek': 'only reads what a share code holds',
  'PUT /api/v1/campaigns/:id/archive': "each member's own tidy-up of his list, not a change of the campaign",
  'PUT /api/v1/campaigns/:id/vanilla':
    "the probe's campaign is not Vanilla: nothing changes (turning Vanilla off is logged as campaign.vanilla_off)",
  'PUT /api/v1/library/:id': 'a private notebook entry of its owner, never shared',
  'DELETE /api/v1/library/:id': 'a private notebook entry of its owner, never shared',
};

/** A stream (the live signals): the status, headers and first bytes over a real connection of its own, then hung up on. */
async function callStream(url: string, token: string | null): Promise<LightMyRequestResponse> {
  const o = await openStream(url, token ? { cookie: `${COOKIE}=${token}` } : {});
  try {
    let body: string;
    if (o.status === 200 && String(o.headers['content-type']).startsWith('text/event-stream')) {
      o.res.setEncoding('utf8');
      body = await new Promise<string>((resolve) => o.res.once('data', (c: string) => resolve(c)));
    } else {
      body = await bodyOf(o);
    }
    return {
      statusCode: o.status,
      headers: o.headers,
      body,
      json: () => JSON.parse(body) as unknown,
    } as unknown as LightMyRequestResponse;
  } finally {
    o.hangUp();
  }
}

describe('leak-test matrix', () => {
  it('has a row for every action, naming exactly the routes that carry it', async () => {
    const s = await startServer();
    expect(Object.keys(MATRIX).sort()).toEqual(Object.keys(ACTIONS).sort());
    const registered = s.app.registeredRoutes.map((r) => `${r.action}: ${r.method} ${r.url}`).sort();
    // a route may be probed again with a query that changes its answer ("…/:wid?rev="): the same route
    const listed = [
      ...new Set(
        Object.entries(MATRIX).flatMap(([action, row]) =>
          Object.keys(row.routes).map((r) => `${action}: ${r.replace(/\?.*$/, '')}`),
        ),
      ),
    ].sort();
    expect(registered).toEqual(listed);
  });

  it('turns away every role the matrix does not list, lets the others through, and shows only the allowed fields', async () => {
    const s = await startAccounts();
    const admin = await s.user('rob', { admin: true, totp: true });
    const player = await s.user('player');
    const victim = await s.user('victim');
    const pendingOne = await s.user('pending', { totp: true });
    const warbandId = randomUUID();
    const spareWarbandId = randomUUID();
    for (const id of [warbandId, spareWarbandId])
      createWarband(
        s.db,
        {
          id,
          ownerId: player.id,
          data: SAVE,
          json: JSON.stringify(SAVE),
          source: 'save',
          note: '',
          appVersion: '',
          copiedFrom: null,
        },
        s.clock.now(),
      );
    const json = JSON.stringify(SAVE);
    const incoming = createShare(
      s.db,
      { from: victim.id, to: player.id, warbandId: null, name: 'Sent', wbType: 'reikland', json },
      s.clock.now(),
    );
    const outgoing = createShare(
      s.db,
      { from: player.id, to: victim.id, warbandId: null, name: 'Sent back', wbType: 'reikland', json },
      s.clock.now(),
    );
    const code = createShare(
      s.db,
      { from: victim.id, to: null, warbandId: null, name: 'By code', wbType: 'reikland', json },
      s.clock.now(),
    );
    // campaigns: one the victim leads (the player in it, the admin outside), one the admin leads
    const t0 = s.clock.now();
    const entry = (c: ReturnType<typeof createCampaign>, playerId: string) =>
      enrol(
        s.db,
        { campaign: c, playerId, warbandId: randomUUID(), data: SAVE, json, copiedFrom: null, appVersion: '' },
        t0,
      ).enrolment;
    const confirm = (c: ReturnType<typeof createCampaign>, e: ReturnType<typeof entry>) => {
      const r = confirmEnrolment(s.db, c, e, c.created_by, t0);
      if (!r.ok) throw new Error(`not confirmed: ${r.error}`);
    };
    const theirs = createCampaign(s.db, { name: 'The Victim’s Campaign', by: victim.id }, t0);
    setMember(s.db, theirs.id, player.id, 'player', victim.id, t0);
    const entered = entry(theirs, victim.id);
    confirm(theirs, entered);
    const own = entry(theirs, player.id);
    const led = createCampaign(s.db, { name: 'The Admin’s Campaign', by: admin.id }, t0);
    setMember(s.db, led.id, player.id, 'player', admin.id, t0);
    setMember(s.db, led.id, victim.id, 'player', admin.id, t0);
    const pending: [string, string] = [entry(led, player.id).id, entry(led, player.id).id];
    const ledEntered = entry(led, player.id);
    confirm(led, ledEntered);
    // battles: one in each campaign; in the admin's an entry and two corrections of the player's
    const battle = createBattle(
      s.db,
      {
        id: randomUUID(),
        campaignId: theirs.id,
        round: 1,
        title: 'The ferry',
        scenario: '',
        district: '',
        warbandIds: [entered.warband_id],
        by: victim.id,
      },
      t0,
    );
    const ledBattle = createBattle(
      s.db,
      {
        id: randomUUID(),
        campaignId: led.id,
        round: 1,
        title: 'The bridge',
        scenario: '',
        district: '',
        warbandIds: [ledEntered.warband_id],
        by: admin.id,
      },
      t0,
    );
    // what the victim's warband asks for two captives of the player's
    const ledDealIds: [string, string] = [randomUUID(), randomUUID()];
    ledDealIds.forEach((did, uid) =>
      s.db
        .prepare(
          `INSERT INTO captive_deals (id, campaign_id, battle_id, warband_id, uid, name, captor_id, kind, gold, status, author_id, created_at)
          VALUES (?, ?, ?, ?, ?, 'Greta', ?, 'ransom', 30, 'open', ?, ?)`,
        )
        .run(did, led.id, ledBattle.id, ledEntered.warband_id, uid, entered.warband_id, victim.id, t0.toISOString()),
    );
    // two corrections of the map the player suggested
    const ledSuggestionIds: [string, string] = [randomUUID(), randomUUID()];
    for (const sid of ledSuggestionIds)
      suggestCorrection(
        s.db,
        led,
        {
          id: sid,
          district: 'cemetery',
          warbandId: ledEntered.warband_id,
          foothold: true,
          reason: 'We won there.',
          by: player.id,
        },
        t0,
      );
    const spareBattle = createBattle(
      s.db,
      {
        id: randomUUID(),
        campaignId: led.id,
        round: 1,
        title: 'The spare ford',
        scenario: '',
        district: '',
        warbandIds: [ledEntered.warband_id],
        by: admin.id,
      },
      t0,
    );
    const ledEntryId = randomUUID();
    putEntry(s.db, ledBattle, { id: ledEntryId, turn: 1, kind: 'event', payload: { text: 'Rain.' }, by: admin.id }, t0);
    const ledProposalIds: [string, string] = [randomUUID(), randomUUID()];
    for (const pid of ledProposalIds)
      putProposal(
        s.db,
        ledBattle,
        { id: pid, entryId: ledEntryId, payload: { text: 'It was snow.' }, by: player.id },
        t0,
      );
    // notes in the victim's campaign: hidden ones the player must never read, and one of the player's own
    const note = (
      text: string,
      visibility: 'public' | 'sealed' | 'leader',
      by: string,
      leader: boolean,
      hidden?: { tag: 'blunder' },
    ) => {
      const nid = randomUUID();
      const r = putNote(
        s.db,
        theirs.id,
        nid,
        {
          battleId: battle.id,
          turn: 1,
          kind: 'general',
          text,
          lang: '',
          visibility,
          mentions: [],
          protocolEntryId: null,
          ...hidden,
        },
        { id: by, leader },
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      return nid;
    };
    note('SEALED-SECRET: the ferryman takes the coin.', 'sealed', victim.id, true, { tag: 'blunder' });
    note('LEADER-SECRET: the Countess pays him.', 'leader', victim.id, true, { tag: 'blunder' });
    const ownNoteId = note('Rain over the Stir.', 'public', player.id, false);
    const ownLibraryItemId = randomUUID();
    putLibraryItem(
      s.db,
      player.id,
      {
        id: ownLibraryItemId,
        kind: 'idea',
        name: 'The ferrymen',
        body: { text: 'Smugglers on the Stir.', topic: 'warband' },
      },
      t0,
    );
    // pictures in the victim's campaign: a leaders' one the player must never see, and the player's own
    const picture = (
      caption: string,
      visibility: 'public' | 'leader',
      by: string,
      leader: boolean,
      stored: boolean,
    ) => {
      const aid = randomUUID();
      const r = putAttachment(
        s.db,
        theirs.id,
        aid,
        {
          battleId: battle.id,
          turn: 1,
          mime: 'image/png',
          bytes: PNG.length,
          width: 1,
          height: 1,
          caption,
          visibility,
        },
        { id: by, leader },
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      if (stored && !storeFile(s.db, join(s.data, 'uploads'), r.row, PNG, 'image/png', by, t0).ok)
        throw new Error('not stored');
      return aid;
    };
    picture('LEADER-SECRET: the Countess’s seal.', 'leader', victim.id, true, true);
    const ownPictureId = picture('The ferry burns.', 'public', player.id, false, true);
    const pendingPictureId = picture('Still on its way.', 'public', player.id, false, false);
    // a campaign the admin takes over: no battle of its own, one of its history
    const taken = createCampaign(s.db, { name: 'The Admin’s Old Campaign', by: admin.id }, t0);
    setMember(s.db, taken.id, player.id, 'player', admin.id, t0);
    const takenEntered = entry(taken, player.id);
    confirm(taken, takenEntered);
    const pastBattleId = randomUUID();
    const past = putPastBattle(
      s.db,
      taken,
      pastBattleId,
      {
        round: 1,
        title: 'The old ferry',
        district: '',
        playedOn: null,
        outcomes: { [takenEntered.warband_id]: 'defeat' },
      },
      admin.id,
      t0,
    );
    if (!past.ok) throw new Error(`${past.error}: ${past.problem}`);
    // a campaign the admin's probe deletes
    const doomed = createCampaign(s.db, { name: 'The Admin’s Doomed Campaign', by: admin.id }, t0);
    setMember(s.db, doomed.id, player.id, 'player', admin.id, t0);
    // the three roles a row does not list (ExtraRole): a viewer in every campaign, a leader of the admin's, a stranger
    const viewer = await s.user('viewer');
    const leader = await s.user('leader');
    const outsider = await s.user('outsider');
    const memberOf: Record<ExtraRole, Map<string, CampaignRole>> = {
      viewer: new Map(),
      leader: new Map(),
      outsider: new Map(),
    };
    for (const [c, by] of [
      [theirs, victim.id],
      [led, admin.id],
      [taken, admin.id],
      [doomed, admin.id],
    ] as const) {
      expect(setMember(s.db, c.id, viewer.id, 'viewer', by, t0)).toBe(true);
      memberOf.viewer.set(c.id, 'viewer');
    }
    for (const c of [led, taken, doomed]) {
      expect(setMember(s.db, c.id, leader.id, 'leader', admin.id, t0)).toBe(true);
      memberOf.leader.set(c.id, 'leader');
    }
    // published chapters, one in each campaign
    const chapter = (c: { id: string }, by: string) => {
      const chid = randomUUID();
      const r = putChapter(
        s.db,
        c.id,
        chid,
        {
          refKey: 'prolog',
          kind: 'prologue',
          publishedOn: '2026-06-01',
          de: {
            label: 'Prolog',
            title: 'Auf Flügeln aus Feuer',
            icDate: '',
            place: '',
            victor: '',
            text: 'Der Komet fiel.',
          },
          en: null,
          place: { segment: 'pre', pos: '5' },
        },
        by,
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      return chid;
    };
    const chapterId = chapter(theirs, victim.id);
    const ledChapterId = chapter(led, admin.id);
    // the background: truths in the victim's campaign no role of the matrix may ever read; plain entries in the admin's, which the probes read, reveal and take out
    const background = (c: { id: string }, by: string, title: string, truth: string) => {
      const eid = randomUUID();
      const r = putBackground(
        s.db,
        c.id,
        eid,
        {
          kind: 'thread',
          title,
          truth,
          playersKnow: '',
          status: 'active',
          reveal: 'hidden',
          hintLimits: '',
          revealFromBattle: null,
          refs: [],
          battleId: null,
          baseSeq: 0,
        },
        by,
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      return eid;
    };
    background(
      theirs,
      victim.id,
      'BACKGROUND-SECRET: who pays the ferryman',
      'BACKGROUND-SECRET: the Countess pays him.',
    );
    const ledBackgroundId = background(led, admin.id, 'The ferryman', 'He is paid by somebody.');
    const spareBackgroundId = background(led, admin.id, 'A spare', 'To be taken out.');
    // hidden NPC warbands (wish #79): one of the victim's campaign no role of the matrix may ever read, plain ones in the admin's, which the probes read and take out
    const npcWarband = (c: { id: string }, by: string, name: string) => {
      const wid = randomUUID();
      const r = putNpcWarband(
        s.db,
        c.id,
        wid,
        {
          name,
          save: {
            planner: true,
            name,
            note: name.startsWith('NPCWARBAND-SECRET') ? 'NPCWARBAND-SECRET: the Count’s own guard.' : '',
          },
          summary: { value: 100, exp: 2, rating: 12, models: 3, kind: 'Mercenaries' },
          baseSeq: 0,
        },
        by,
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      return wid;
    };
    npcWarband(theirs, victim.id, 'NPCWARBAND-SECRET: the Count’s guard');
    const ledNpcWarbandId = npcWarband(led, admin.id, 'The Watch');
    const spareNpcWarbandId = npcWarband(led, admin.id, 'A spare watch');
    // questions in the victim's campaign: one asked of the victim that no role of the matrix may read, and one asked of the player
    const question = (text: string, to: string) => {
      const qid = randomUUID();
      const r = putQuestion(
        s.db,
        theirs.id,
        qid,
        { to, text, battleId: battle.id, status: 'open' },
        { id: victim.id },
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      return qid;
    };
    question('QUESTION-SECRET: what does the captain know about the ferryman?', victim.id);
    const ownQuestionId = question('How did the night after the ferry go?', player.id);
    // the world of the admin's campaign: a faction to rate, a spare to take out, an NPC and a reputation event to take out
    const faction = (nameEn: string) => {
      const fid = randomUUID();
      const r = putFaction(s.db, led.id, fid, { nameDe: '', nameEn, publicStatus: '' }, { id: admin.id }, t0);
      if (!r.ok) throw new Error(r.error);
      return fid;
    };
    const ledFactionId = faction('The Watch');
    const spareFactionId = faction('A spare faction');
    const ledNpcId = randomUUID();
    const npcMade = putNpc(
      s.db,
      led.id,
      ledNpcId,
      {
        factionId: ledFactionId,
        nameDe: '',
        nameEn: 'Captain Brandt',
        publicStatus: 'alive',
        statlineTts: '',
        named: false,
        profile: null,
      },
      { id: admin.id },
      t0,
    );
    if (!npcMade.ok) throw new Error(npcMade.error);
    const ledEventId = randomUUID();
    const eventMade = addReputation(
      s.db,
      led.id,
      ledEventId,
      { warbandId: ledEntered.warband_id, factionId: ledFactionId, delta: 1, reason: 'Paid the toll.', battleId: null },
      { id: admin.id },
      t0,
    );
    if (!eventMade.ok) throw new Error(eventMade.error);
    // scenarios: a draft in the victim's campaign no role of the matrix may read, a released one the player reads; drafts in the admin's, which the probes release and take out
    const scenario = (c: { id: string }, by: string, title: string, body: string, npcs: ScenarioInput['npcs'] = []) => {
      const sid = randomUUID();
      const r = putScenario(s.db, c.id, sid, { title, body, npcStatlines: '', npcs, baseSeq: 0 }, by, t0);
      if (!r.ok) throw new Error(r.error);
      return sid;
    };
    scenario(
      theirs,
      victim.id,
      'SCENARIO-SECRET: the ambush',
      'SCENARIO-SECRET: the Countess’s men wait at the ferry.',
    );
    // a played scenario with an NPC whose name, a characteristic, skills and rules are hidden: the player reads "?" there (ADR 0022)
    const playedScenario = scenario(theirs, victim.id, 'The night at the ferry', 'Rules of the night.', [
      {
        id: randomUUID(),
        name: 'NPC-HIDDEN-SECRET Voss',
        type: 'NPC-HIDDEN-SECRET Hero',
        profile: { M: '4', WS: 'NPC-HIDDEN-SECRET' },
        sv: '5+',
        skills: [{ name: 'NPC-HIDDEN-SECRET skill', text: '' }],
        equipment: 'Boat hook',
        equipmentTips: [{ name: 'Boat hook', text: 'NPC-HIDDEN-SECRET tooltip' }],
        rules: 'NPC-HIDDEN-SECRET rule',
        from: { kind: 'hired', key: 'hired/ogre', label: 'NPC-HIDDEN-SECRET Ogre' },
        hidden: ['name', 'WS', 'skills', 'equipmentTips', 'rules'],
      },
    ]);
    const played = releaseScenario(s.db, theirs.id, playedScenario, battle.id, victim.id, t0);
    if (!played.ok) throw new Error(played.error);
    const ledScenarioId = scenario(led, admin.id, 'A draft', 'To be released.');
    const spareScenarioId = scenario(led, admin.id, 'A spare draft', 'To be taken out.');
    // style guides: one in the victim's campaign no role of the matrix may read, one in the admin's, which the probes read and change
    const secretStyle = putStyle(
      s.db,
      theirs.id,
      { text: 'STYLE-SECRET: never name the Countess.', baseSeq: 0 },
      victim.id,
      t0,
    );
    if (!secretStyle.ok) throw new Error(secretStyle.error);
    const secretPlan = putPlan(
      s.db,
      theirs.id,
      2,
      { text: 'PLAN-SECRET: the ferryman dies at the jetty.', baseSeq: 0 },
      victim.id,
      t0,
    );
    if (!secretPlan.ok) throw new Error(secretPlan.error);
    // opponents: a group and a skill in the victim's campaign no role of the matrix may read, a spare group and skill in the admin's for the probes to take out
    const opp = (c: { id: string }, by: string, name: string, skill: string) => {
      const gid = randomUUID(),
        sid = randomUUID();
      const g = putGroup(
        s.db,
        c.id,
        gid,
        {
          name,
          note: '',
          profiles: [
            {
              id: 'p1',
              name,
              type: 'Henchman',
              count: 1,
              profile: { M: '4' },
              sv: '',
              skills: [{ name: skill, text: skill }],
              equipment: '',
              equipmentTips: [],
              rules: '',
              note: '',
              from: null,
            },
          ],
          baseSeq: 0,
        },
        by,
        t0,
      );
      const k = putSkill(s.db, c.id, sid, { name: skill, text: skill, baseSeq: 0 }, by, t0);
      if (!g.ok || !k.ok) throw new Error('opponents');
      return { gid, sid };
    };
    opp(theirs, victim.id, 'OPPONENT-SECRET: the Countess’s guard', 'OPPONENT-SECRET skill');
    const spareOpp = opp(led, admin.id, 'Spare gang', 'Spare skill');
    const ledStyle = putStyle(s.db, led.id, { text: 'German, past tense.', baseSeq: 0 }, admin.id, t0);
    if (!ledStyle.ok) throw new Error(ledStyle.error);
    // chapter drafts: one in the victim's campaign no role of the matrix may read, two in the admin's, which the probes publish and throw away
    const draft = (c: { id: string }, by: string, title: string, text: string) => {
      const did = randomUUID();
      const r = putDraft(
        s.db,
        c.id,
        did,
        {
          refKey: 'battle-1',
          kind: 'battle',
          lang: 'de',
          title,
          label: '',
          icDate: '',
          place: '',
          victor: '',
          text,
          baseSeq: 0,
        },
        by,
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      return did;
    };
    draft(theirs, victim.id, 'DRAFT-SECRET: der Verrat', 'DRAFT-SECRET: Die Gräfin zahlt den Fährmann.');
    const ledDraftId = draft(led, admin.id, 'Der Entwurf', 'Ein Entwurf, der veröffentlicht wird.');
    const spareDraftId = draft(led, admin.id, 'Ein zweiter Entwurf', 'Ein Entwurf, der verworfen wird.');
    // problem reports: the player's own one, which the probes read and sort, and two of the victim's – their words and a warband copy – that no role of the matrix may read in the list or among their own
    const bug = (by: string, title: string, text: string, save?: Record<string, unknown>, campaignId?: string) => {
      const id = randomUUID();
      const r = reportBug(
        s.db,
        by,
        {
          id,
          kind: 'bug',
          title,
          text,
          sourceRef: '',
          appVersion: '',
          device: '',
          view: '',
          context: null,
          jsErrors: [],
          attach: save ? { warbandId: randomUUID(), rev: 1, save } : null,
          attachCampaign: campaignId ?? null,
        },
        t0,
      );
      if (!r.ok) throw new Error(r.error);
      return id;
    };
    const bugId = bug(player.id, 'The roster does not scroll', 'It stops at the third hero.');
    bug(victim.id, 'Gold drifts', 'BUG-SECRET: the Countess pays the ferryman.', {
      name: 'BUG-SECRET: the Countess’s warband',
    });
    // and one of the victim's that carries the structure of their campaign (wish 253): only the admin may read it, and the matrix reads none of the victim's
    bug(victim.id, 'The round is off', 'BUG-SECRET: the round counter.', undefined, theirs.id);
    const ctx: ProbeContext = {
      victimId: victim.id,
      victimName: victim.username,
      inviteToken: s.invite().token,
      spareInviteId: s.invite().id,
      code: () => pendingOne.code(),
      username: player.username,
      password: 'correct horse battery',
      warbandId,
      spareWarbandId,
      save: SAVE,
      headRev: () => warbandById(s.db, warbandId)!.head_rev,
      incomingShareId: incoming.id,
      outgoingShareId: outgoing.id,
      shareCode: code.code!,
      campaignId: theirs.id,
      enteredWarbandId: entered.warband_id,
      ownEnrolmentId: own.id,
      ledCampaignId: led.id,
      pendingEnrolmentIds: pending,
      battleId: battle.id,
      ledBattleId: ledBattle.id,
      spareBattleId: spareBattle.id,
      ledEntryId,
      ledProposalIds,
      ledSuggestionIds,
      ledDealIds,
      ledWarbandId: ledEntered.warband_id,
      ownNoteId,
      ownLibraryItemId,
      ownPictureId,
      pendingPictureId,
      doomedCampaignId: doomed.id,
      doomedCampaignName: doomed.name,
      historyCampaignId: taken.id,
      historyWarbandId: takenEntered.warband_id,
      pastBattleId,
      chapterId,
      ledChapterId,
      ledBackgroundId,
      spareBackgroundId,
      ledNpcWarbandId,
      spareNpcWarbandId,
      userId: player.id,
      ownQuestionId,
      ledFactionId,
      spareFactionId,
      ledNpcId,
      ledEventId,
      ledScenarioId,
      spareScenarioId,
      ledStyleSeq: ledStyle.style.seq,
      spareOpponentGroupId: spareOpp.gid,
      spareOpponentSkillId: spareOpp.sid,
      ledDraftId,
      spareDraftId,
      bugId,
    };
    // names one signs in with, unlike anything else in the answers: they are for their owner and the admin tools only (Rob, 28.12.2026)
    const loginOf = new Map(
      (s.db.prepare('SELECT id, username FROM users').all() as { id: string; username: string }[]).map((u) => [
        u.id,
        `login.${u.username}.name`,
      ]),
    );
    for (const [id, login] of loginOf) s.db.prepare('UPDATE users SET username = ? WHERE id = ?').run(login, id);
    ctx.username = loginOf.get(player.id)!;
    const idOf: Partial<Record<Role, string>> = {
      pending: pendingOne.id,
      user: player.id,
      admin: admin.id,
      viewer: viewer.id,
      leader: leader.id,
      outsider: outsider.id,
    };
    // a fresh session per request: a probe may sign its role out
    const tokenFor: Record<Role, () => string | null> = {
      anonymous: () => null,
      pending: () => pendingOne.session('totp'),
      user: () => player.session(),
      admin: () => admin.session(),
      viewer: () => viewer.session(),
      leader: () => leader.session(),
      outsider: () => outsider.session(),
    };
    /** What an extra role may do with a probe, from the action's kind (policy.ts) and the campaign the probe is aimed at. Written out here, not
        taken from can(): the answer is compared with what the handler really does. A new kind of target fails here until it is added. */
    const expected = (role: ExtraRole, action: Action, url: string): boolean => {
      const def = ACTIONS[action] as { who: string; target?: string };
      if (def.who === 'public') return true;
      if (def.who === 'pending' || def.who === 'admin') return false; // none of the extra roles is between password and code, or an admin
      if (def.who !== 'user') throw new Error(`${action}: unknown kind "${def.who}"`);
      if (!def.target) return true;
      if (def.target === 'owner') return false; // they own nothing the probes touch
      const id = /\/campaigns\/([0-9a-f-]{36})/.exec(url)?.[1];
      if (!id) throw new Error(`${action}: the probe ${url} names no campaign`);
      const mine = memberOf[role].get(id);
      if (!mine) return false;
      if (def.target === 'member') return true;
      if (def.target === 'player') return mine === 'leader' || mine === 'player';
      if (def.target === 'leader') return mine === 'leader';
      throw new Error(`${action}: unknown target "${def.target}"`);
    };
    const problems: string[] = [];
    const lastSeq = () => (s.db.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM audit_log').get() as { n: number }).n;
    /** The routes that changed something and left no entry in the audit log, whoever called them. */
    const unlogged = new Set<string>();
    let probes = 0;
    /** Allowed writes of the leader that are not sent: the admin has just done them in the same campaign (a spare thing taken out is gone for the
        next caller), and the leader's right to them is the admin's. Their refusals and every read are checked. */
    const notSent: string[] = [];
    const extraDecisions: Record<ExtraRole, { allowed: number; refused: number }> = {
      viewer: { allowed: 0, refused: 0 },
      leader: { allowed: 0, refused: 0 },
      outsider: { allowed: 0, refused: 0 },
    };
    for (const [action, row] of Object.entries(MATRIX) as [Action, (typeof MATRIX)[Action]][]) {
      for (const [route, probe] of Object.entries(row.routes)) {
        for (const role of ROLES) {
          const p = probe(ctx);
          const extra = (EXTRA_ROLES as Role[]).includes(role);
          const mayDo = extra ? expected(role as ExtraRole, action, p.url) : row.allowed.includes(role);
          if (extra) extraDecisions[role as ExtraRole][mayDo ? 'allowed' : 'refused']++;
          if (role === 'leader' && mayDo && p.method !== 'GET' && p.method !== 'HEAD' && /\/campaigns\//.test(p.url)) {
            notSent.push(`${route} (${action})`);
            probes++;
            continue;
          }
          const seqBefore = lastSeq();
          const res = p.stream
            ? await callStream(`${s.url}${p.url}`, tokenFor[role]())
            : await s.call({
                method: p.method,
                url: p.url,
                body: p.body,
                token: tokenFor[role](),
                ...(p.headers ? { headers: p.headers } : {}),
              });
          probes++;
          const where = `${role} ${route} (${action})`;
          const json =
            (res.headers['content-type'] ?? '').startsWith('application/json') && res.body
              ? (res.json() as Record<string, unknown>)
              : null;
          // someone else's warband, or a campaign one is not part of, does not exist for them: there a 404 is the refusal
          const owned = !!(ACTIONS[action] as { target?: string }).target;
          const denied =
            ((res.statusCode === 401 || res.statusCode === 403) && DENIED.includes(String(json?.error))) ||
            (owned && res.statusCode === 404 && json?.error === 'not_found');
          if (!mayDo) {
            if (!denied)
              problems.push(`${where}: expected to be turned away, got ${res.statusCode} ${res.body.slice(0, 80)}`);
            else if (Object.keys(json!).join() !== 'error')
              problems.push(`${where}: a refusal says more than the error: ${res.body}`);
            continue;
          }
          if (denied) {
            problems.push(`${where}: turned away (${res.statusCode})`);
            continue;
          }
          if (!extra && p.method !== 'GET' && p.method !== 'HEAD' && res.statusCode < 300 && lastSeq() === seqBefore)
            unlogged.add(route);
          if (json) {
            const found = walk(json);
            // the sign-in answers with the account it was given; the admin tools are about the accounts
            if (action !== 'auth.login' && (ACTIONS[action] as { who: string }).who !== 'admin')
              for (const [id, login] of loginOf)
                if (id !== idOf[role] && found.values.some((v) => v.includes(login)))
                  problems.push(`${where}: answer carries the login name of someone else (${login})`);
            for (const k of found.keys.filter((k) => SECRET_KEYS.includes(k)))
              problems.push(`${where}: answer carries "${k}"`);
            for (const v of found.values.filter((v) => SECRET_VALUES.some((re) => re.test(v))))
              problems.push(`${where}: answer carries a secret value ${v.slice(0, 12)}…`);
            if (res.statusCode < 300) {
              // an extra role is shown what the same action shows a player, else what it shows the admin, else everybody
              const allowed =
                row.fields?.[role] ??
                (extra ? (row.fields?.user ?? row.fields?.admin ?? row.fields?.anonymous) : undefined);
              if (!allowed) problems.push(`${where}: no fields listed for a JSON answer`);
              else
                for (const k of Object.keys(json).filter((k) => !allowed.includes(k)))
                  problems.push(`${where}: field "${k}" is not in the matrix`);
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
    // every change is in the audit log (#200); a route that is not, is named here with the reason
    expect([...unlogged].sort()).toEqual(Object.keys(NOT_AUDITED).sort());
    expect(probes).toBe(Object.values(MATRIX).reduce((n, r) => n + Object.keys(r.routes).length, 0) * ROLES.length);
    // the decisions the three extra roles were held to are not all one way: each is let through somewhere and turned away somewhere
    for (const r of EXTRA_ROLES) {
      expect(extraDecisions[r].allowed, `${r} allowed`).toBeGreaterThan(5);
      expect(extraDecisions[r].refused, `${r} refused`).toBeGreaterThan(20);
    }
    // the leader's unsent writes are all writes aimed at a campaign the leader leads, and there are some
    expect(notSent.length).toBeGreaterThan(10);
  });

  it('an admin without the authenticator may only look after the own account', async () => {
    const s = await startAccounts();
    const admin = await s.user('rob', { admin: true });
    const token = admin.session();
    expect((await s.call({ url: '/api/v1/admin/users', token })).json()).toEqual({ error: 'forbidden' });
    expect((await s.call({ url: '/api/v1/admin/audit', token })).statusCode).toBe(403);
    expect((await s.call({ url: '/api/v1/admin/invites', body: {}, token })).statusCode).toBe(403);
    const me = (await s.call({ url: '/api/v1/auth/me', token })).json() as { user: { mustSetUpTotp: boolean } };
    expect(me.user.mustSetUpTotp).toBe(true);
    expect((await s.call({ url: '/api/v1/auth/sessions', token })).statusCode).toBe(200);
    expect((await s.call({ url: '/api/v1/account/totp/setup', body: {}, token })).statusCode).toBe(200);
  });

  it('anonymous: health shows only its allowed fields', async () => {
    const s = await startServer();
    const body = (await (await fetch(`${s.url}/api/v1/health`)).json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([...MATRIX['health.read'].fields!.anonymous!].sort());
  });
});
