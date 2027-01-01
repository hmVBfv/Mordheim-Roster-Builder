/* The AI pack leaves out nothing the change list knows: the capture and its ransom, games to miss, whom he hates, causes, what happened
   between the battles, and what the round brought. Built from a warband's own states, as a leader's device does it. */
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import type { BattlePackInput, WarbandState } from '../src/index.ts';
import { loadGameData } from '../src/node.ts';

const data = loadGameData();
const ctx = (s: WarbandState) => core.ctxOf(data, s);
const HS = 'hs1';

function played() {
  let mark: WarbandState = {
    ...core.newWarband(data, 'merc'),
    name: 'Silver Caravan',
    campaign: { on: true, round: 1, districts: {}, battles: [{ id: 1, round: 1, outcome: 'Victory' }] },
  };
  for (const u of ['capt', 'champ', 'champ']) mark = core.addUnit(ctx(mark), u);
  mark = core.openLedger(ctx(core.hireHS(ctx(mark), 'ogre', HS)));
  const [capt, first, second] = mark.models.map((m) => m.uid) as [number, number, number];
  // between the battles: a game to miss
  const fought = core.injure(ctx(mark), second, { hero: { code: '23', d6: 4 } });
  // the battle
  let a = core.injure(ctx(fought), capt, { hero: { code: '61', captured: { fate: 'held', by: 'Clan Skrittle' } } });
  a = core.injure(ctx(a), first, { hero: { code: '35', games: 2 } });
  a = core.injure(ctx(a), first, { hero: { code: '56', d6: 1, hates: 'Ogre Bodyguard' } });
  a = core.recordExploration(ctx(a), 1, { rolled: [4, 6], by: 'entered' });
  a = core.sellWyrdstone(ctx(a), 1, 1);
  a = core.releaseCaptive(ctx(a), capt, { fate: 'ransomed', gold: 40 });
  a = core.dismissUpkeep(ctx(a), 1, HS);
  return { mark, fought, after: a, capt, first, second };
}

function packOf(p: ReturnType<typeof played>): string {
  const { mark, fought, after } = p;
  const changes = core.changesSinceMark(data, { before: mark, fought, after }, 1);
  const input: BattlePackInput = {
    kind: 'battle',
    round: 1,
    campaign: 'Test',
    battle: { round: 1, title: '', district: '', playedAt: null, scenario: null },
    warbands: [
      {
        warbandId: 'w',
        name: 'Silver Caravan',
        type: 'Mercenaries',
        player: 'Anna',
        outcome: 'Victory',
        changes: changes.map((c) => ({ ...c, uid: c.uid, cause: core.causeOf(data, after, c) ?? undefined })),
        explain: {},
        interlude: '',
        brought: core.roundBrought(after, 1),
      },
    ],
    casualties: [],
    story: [],
    roundNotes: [],
    canon: [],
    world: { districts: [], factions: [], people: [], reputation: [] },
    background: [],
    chapters: [],
    lastChapter: null,
    style: '',
  };
  return core.buildPack(data, input, { parts: core.PACK_PARTS, lang: 'en' });
}

/** The text of one "## " section. */
const section = (md: string, title: string) => {
  const from = md.indexOf(`\n## ${title}\n`);
  expect(from, title).toBeGreaterThan(-1);
  const to = md.indexOf('\n## ', from + 4);
  return md.slice(from, to < 0 ? undefined : to);
};

describe('the AI pack of a round', () => {
  const md = packOf(played());

  it('tells the capture and how it ended, the games to miss and whom he hates', () => {
    const s = section(md, 'Aftermath');
    expect(s).toContain('was captured and ransomed for 40 gc');
    expect(s).toContain('has to miss the next 2 games');
    expect(s).toContain('Bitter Enmity (hates Ogre Bodyguard)');
  });

  it('gives the cause the change list gives', () => {
    expect(md).toContain('left the warband. Cause: Dismissed after battle 1, upkeep of');
    expect(md).toMatch(/wyrdstone 0 → \d+\. Cause: Found \d+ shards? exploring; Sold 1 wyrdstone shard/);
  });

  it('keeps what happened between the battles apart', () => {
    const s = section(md, 'Between the battles');
    expect(s).toContain('has to miss the next game');
    expect(section(md, 'Aftermath')).not.toContain('has to miss the next game.');
  });

  it('says what the round brought, gold with its reason', () => {
    const s = section(md, 'What the round brought');
    expect(s).toMatch(/- Explored with 6, 4 \(10\): \d+ shards?/);
    expect(s).toMatch(/- Sold 1 wyrdstone shard for \d+ gc\. \(\+\d+ gc\)/);
    expect(s).toContain('- Ransom for Mercenary Captain (−40 gc)');
  });
});

describe('the words of a change', () => {
  const say = (kind: string, payload: Record<string, unknown>, name = 'Otto') =>
    core.describeChange(data, { kind, uid: 1, name, payload, changeKey: 'k' } as core.Change);

  it('does not name a man twice who bears his group’s name', () => {
    expect(say('died', { hero: false, memberName: 'Otto' })).toBe('was slain');
    expect(say('died', { hero: false, memberName: 'Fritz' })).toBe('Fritz was slain');
  });

  it('makes the warband the subject of a district', () => {
    expect(say('district', { before: 'none', after: 'control' }, 'Market Square')).toBe(
      'gained control of Market Square',
    );
    expect(say('district', { before: 'none', after: 'foothold' }, 'Market Square')).toBe(
      'gained a foothold in Market Square',
    );
    expect(say('district', { before: 'control', after: 'foothold' }, 'Market Square')).toBe(
      'went from control to foothold in Market Square',
    );
    expect(say('district', { before: 'foothold', after: 'none' }, 'Market Square')).toBe(
      'lost the foothold in Market Square',
    );
  });

  it('says a served game as such', () => {
    expect(say('misses', { before: 1, after: 0 })).toBe('sat out a game and is fit again');
    expect(say('misses', { before: 2, after: 1 })).toBe('sat out a game, 1 still to miss');
  });
});
