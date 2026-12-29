/* The roster screen shows what core's rules say, for every kind of warband. */
import * as core from '@mordheim/core';
import { describe, expect, it } from 'vitest';
import { data, fixtures } from '../test/data.ts';
import {
  type FallenGroup,
  cardChips,
  CHIPS_IN_ROW,
  createWarband,
  editableState,
  newWarbandChoice,
  rosterView,
  STATS,
  unitChips,
  unitRow,
} from './view.ts';

describe('roster view', () => {
  it.each(fixtures.filter((_, i) => i % 4 === 0).map((f) => [f.label, f] as const))('%s', (_l, f) => {
    const v = rosterView(data, f.state);
    const ctx = core.ctxOf(data, core.normalizeState(core.ctxOf(data, f.state)));
    expect(v.rating).toBe(core.totalRating(ctx));
    expect(v.gold).toBe(core.goldCurrent(ctx));
    expect(v.warnings).toEqual(core.warbandWarnings(ctx));
    expect(v.heroes.length + v.henchmen.length).toBe(ctx.s.models.length);
    for (const w of [...v.heroes, ...v.henchmen]) {
      expect(w.stats.map((c) => c.key)).toEqual([...STATS]);
      expect(w.name).not.toBe('');
    }
    expect(v.hires.length).toBe((ctx.s.hired ?? []).length + (ctx.s.dp ?? []).length);
  });

  /* Rob, 29.09.2026: experience was a bare number. The Roster Builder frames
     every step of the track, dashes those below the starting experience,
     fills those reached and marks the next one (legacy xpBar); Hired Swords
     follow the Henchmen's steps; Dramatis Personae gain none. */
  it('shows experience as the steps of the track', () => {
    let s = core.newWarband(data, 'merc');
    for (const id of ['capt', 'warr']) s = core.addUnit(core.ctxOf(data, s), id);
    s = core.hireHS(core.ctxOf(data, s), 'ogre');
    s = structuredClone(s);
    s.models[0]!.exp = 25;
    s.models[1]!.exp = 6;
    s.hired![0]!.exp = 5;
    const v = rosterView(data, s);
    const steps = (x: { steps: { at: number; state: string }[] } | null) =>
      x?.steps.map((st) => `${st.at}:${st.state}`).join(' ');
    expect(steps(v.heroes[0]!.xp)).toBe(
      '2:base 4:base 6:base 8:base 11:base 14:base 17:base 20:base 24:on 28:next 32:open 36:open 41:open 46:open 51:open 57:open 63:open 69:open 76:open 83:open 90:open',
    );
    expect(v.heroes[0]!.xp?.next).toBe(28);
    expect(steps(v.henchmen[0]!.xp)).toBe('2:on 5:on 9:next 14:open');
    expect(steps(v.hires[0]!.xp)).toBe('2:on 5:on 9:next 14:open');
    expect(v.hires[0]!.advanceDue).toBe(true);
  });

  it('shows no track where there is no experience', () => {
    const noxp = fixtures.flatMap((f) => {
      const ctx = core.ctxOf(data, f.state);
      return f.state.models.filter((m) => core.unitDef(ctx, m.uid_def)?.noxp).map((m) => [f, m.uid] as const);
    })[0];
    expect(noxp).toBeDefined();
    const w = [...rosterView(data, noxp![0].state).henchmen, ...rosterView(data, noxp![0].state).heroes].find(
      (x) => x.key === String(noxp![1]),
    );
    expect(w?.xp).toBeNull();
    const dp = fixtures
      .map((f) => rosterView(data, f.state).hires.find((h) => h.kind === 'Dramatis Personae'))
      .find(Boolean);
    expect(dp).toBeDefined();
    expect(dp!.xp).toBeNull();
  });

  it('marks what differs from the unit profile, and a group by its size', () => {
    const f =
      fixtures.find((x) =>
        x.state.models.some((m) => Object.keys(m.adv ?? {}).length || (m.inj ?? []).some((j) => j.mod)),
      ) ?? fixtures[0]!;
    const v = rosterView(data, f.state);
    expect([...v.heroes, ...v.henchmen].some((w) => w.stats.some((c) => c.changed))).toBe(true);
    const g = fixtures.flatMap((x) => rosterView(data, x.state).henchmen).find((w) => w.count > 1);
    expect(g?.count).toBeGreaterThan(1);
  });
});

/* Phase 3a: what the screen needs to change a roster. */
/* Wish #96 (Rob, 26.10.2026): the racial maximums stand under the profile, in a smaller line. */
describe('the racial maximum under the profile (#96)', () => {
  it('a warrior carries the maximums of his race, in the order of the profile; none where none is on file', () => {
    let named = 0;
    for (const f of fixtures.filter((_, i) => i % 3 === 0)) {
      const ctx = core.ctxOf(data, core.normalizeState(core.ctxOf(data, f.state)));
      for (const w of [...rosterView(data, f.state).heroes, ...rosterView(data, f.state).henchmen]) {
        const mi = core.maxInfo(
          ctx,
          ctx.s.models.find((m) => m.uid === w.uid)!,
        );
        if (!mi) {
          expect(w.max).toBeNull();
          continue;
        }
        named++;
        // the race in English (B14); a Chosen of Chaos comes without a key and uses the Warrior of Chaos maxima
        expect(w.max).toEqual({ label: data.RACE_EN[mi.key ?? 'woc'], cells: STATS.map((k) => String(mi.prof[k])) });
      }
    }
    expect(named).toBeGreaterThan(10);
  });

  it('a Hired Sword carries the maximums of his race', () => {
    const f = fixtures.find((x) => (x.state.hired ?? []).length > 0)!;
    const ctx = core.ctxOf(data, core.normalizeState(core.ctxOf(data, f.state)));
    const hs = rosterView(data, f.state).hires.find((h) => h.kind === 'Hired Sword')!;
    const rec = (ctx.s.hired ?? []).find((r) => r.uid === hs.uid)!;
    const mx = core.hsRaceMax(ctx, ctx.data.HIREDSWORDS[rec.key])!;
    expect(hs.max?.cells).toEqual(STATS.map((k) => String(mx[k])));
  });
});

describe('editing a roster', () => {
  const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
  const fresh = () => createWarband(data, 'merc', null, 'The Grey Company');

  it('starts a warband as the Roster Builder does: name, variant and its gold', () => {
    const s = fresh();
    expect(s.name).toBe('The Grey Company');
    expect(rosterView(data, s).gold).toBe(data.WARBANDS.merc!.gold);
    const t = createWarband(data, 'tileans', 'trantio', '  ');
    expect(t.subtype).toBe('trantio');
    expect(t.name).toBe(data.WARBANDS.tileans!.name);
    const trantio = data.WARBANDS.tileans!.subtypes!.find((x) => x.key === 'trantio')!;
    expect(rosterView(data, t).gold).toBe(trantio.gold);
    expect(newWarbandChoice(data, 'merc')?.subtypes.map((x) => x.key)).toEqual(['reik', 'midd', 'mari']);
    expect(newWarbandChoice(data, 'nope')).toBeNull();
  });

  it('lists the units to recruit, grouped, with limits, prices and why not', () => {
    let s = fresh();
    const unit = (id: string) =>
      rosterView(data, s)
        .recruit.flatMap((g) => g.units)
        .find((u) => u.id === id)!;
    expect(rosterView(data, s).recruit.map((g) => g.label)).toEqual(['Heroes', 'Henchmen']);
    expect(unit('capt')).toMatchObject({
      limit: '=1',
      cost: core.unitBaseCost(ctx(s), core.unitDef(ctx(s), 'capt')!),
      why: null,
    });
    s = core.addUnit(ctx(s), 'capt');
    expect(unit('capt').why).toBe('the warband has its leader');
    s = core.addUnit(ctx(s), 'champ');
    s = core.addUnit(ctx(s), 'champ');
    expect(unit('champ').why).toBe('the warband has all 2 it may have');
    s = core.setHouseNum(ctx(s), 'heroes', 3);
    expect(unit('young').why).toBe('the warband has its 3 Heroes');
    expect(unit('warr').why).toBeNull();
  });

  it('offers a recruit with the bonus of the warband’s city: a Reikland Marksman has BS 4', () => {
    const bs = (subtype: string) => {
      const mark = rosterView(data, createWarband(data, 'merc', subtype, ''))
        .recruit.flatMap((g) => g.units)
        .find((u) => u.id === 'mark')!;
      return mark.stats.find((c) => c.key === 'BS')!;
    };
    expect(bs('reik')).toMatchObject({ value: '4', tone: 'better' });
    expect(bs('mari')).toMatchObject({ value: '3', changed: false });
  });

  /* A captive is held by a warband, so the card names it, not only its type. */
  it('names the warband that holds a captive, from the battle he was taken in', () => {
    const base = core.addUnit(ctx(fresh()), 'capt');
    let s = base;
    const held = (by: string, sides: { key: string; name: string; wb: string }[]) => {
      s = structuredClone(base);
      s.models[0]!.captive = { by, round: 1, casualtyId: 5 };
      s.campaign = {
        ...s.campaign,
        on: true,
        casualties: [{ id: 5, battleId: 2, attacker: { uid: null, name: 'Sergeant', wb: 'merc' } }] as never,
        battles: [{ id: 2, sides }] as never,
      };
      return rosterView(data, s).heroes[0]!.captive;
    };
    const us = { key: 'me', name: 'The Grey Company', wb: 'merc' };
    const them = { key: '', name: 'The Iron Ravens', wb: 'merc' };
    expect(held('the Mercenaries', [us, them])).toBe('The Iron Ravens');
    expect(unitChips(rosterView(data, s).heroes[0]!).map((c) => c.label)).toContain('Captive of The Iron Ravens');
    // two of that type fought: which of them is not known, so the words that were stored stay
    expect(held('the Mercenaries', [us, them, { ...them, name: 'The Red Hand' }])).toBe('the Mercenaries');
    // a name somebody typed stays as typed
    expect(held('Gorbag', [us, them])).toBe('Gorbag');
    s = structuredClone(s);
    s.models[0]!.captive = { by: 'the Mercenaries', round: 1 };
    expect(rosterView(data, s).heroes[0]!.captive).toBe('the Mercenaries');
  });

  it('keeps the name of the one man left in a group, with the type behind it', () => {
    let s = core.addUnit(ctx(fresh()), 'mark');
    const uid = s.models[0]!.uid;
    s = core.setMemberName(ctx(s), uid, 0, 'Jörg');
    let g = rosterView(data, s).henchmen[0]!;
    expect(unitRow(g)).toMatchObject({ name: 'Jörg', sub: 'Marksman · group' });
    // the group has no name of its own, so the field to name it stays empty
    expect(g.givenName).toBe('');
    // with a second man, or a name of its own, the group is called as before
    s = core.setQty(ctx(s), uid, 2);
    expect(unitRow(rosterView(data, s).henchmen[0]!).name).toBe('Marksman');
    s = core.setModelName(ctx(core.setQty(ctx(s), uid, 1)), uid, 'The Eyes');
    g = rosterView(data, s).henchmen[0]!;
    expect(g.name).toBe('The Eyes');
    expect(g.givenName).toBe('The Eyes');
  });

  /* Report #137: the Sea dragon cloak improves the save, the card says so with a star. */
  it('shows the save one better, with a star, for a Sea dragon cloak (#137)', () => {
    let s = fresh();
    s = core.addUnit(ctx(s), 'capt');
    const uid = s.models[0]!.uid;
    s = core.setEqQty(ctx(s), uid, 'Leichte Rüstung', 1);
    expect(rosterView(data, s).heroes[0]!.save).toBe('6+');
    s = core.addRare(ctx(s), uid, 'Seedrachen-Umhang');
    expect(rosterView(data, s).heroes[0]!.save).toBe('5+*');
  });

  /* Wish #131: the profile is on each line of the recruit list, to judge an addition before making it. */
  it('gives every unit to recruit its profile, the nine characteristics in order (#131)', () => {
    const units = rosterView(data, fresh()).recruit.flatMap((g) => g.units);
    const capt = units.find((u) => u.id === 'capt')!;
    expect(capt.stats.map((c) => c.key)).toEqual(['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'Ld']);
    expect(capt.stats.map((c) => c.value)).toEqual(['4', '4', '4', '3', '3', '1', '4', '1', '8']);
    expect(units.every((u) => u.stats.length === 0 || u.stats.length === 9)).toBe(true);
    expect(units.filter((u) => u.stats.length === 9).length).toBeGreaterThan(1);
  });

  it('a limit that hangs on other units shows its current maximum and says why nothing more may join (#46)', () => {
    let s = createWarband(data, 'orcmob', null, 'Test');
    s = core.addUnit(ctx(s), 'boss');
    s = core.addUnit(ctx(s), 'goblin');
    s = core.setQty(ctx(s), s.models.find((m) => m.uid_def === 'goblin')!.uid, 2);
    const unit = (w: core.WarbandState, id: string) =>
      rosterView(data, w)
        .recruit.flatMap((g) => g.units)
        .find((u) => u.id === id)!;
    expect(unit(s, 'goblin')).toMatchObject({
      limit: '0–2',
      why: "the warband has all 2 it may have: at most 2 for each Orc Boss, Orc Shaman, Orc Big 'Un or Orc Boyz in the warband (1 now)",
    });
    expect(unit(s, 'squig')).toMatchObject({ limit: '0–2', why: null });
    const l = core.addUnit(ctx(createWarband(data, 'lizardmen', null, 'Test')), 'skinkpriest');
    expect(unit(l, 'saurusbrave')).toMatchObject({
      limit: '0–0',
      why: 'the warband has all 0 it may have: never more than the Skink Brave in the warband (0 now)',
    });
  });

  it('shows the recruit notes of every warband as plain text, without markup', () => {
    const marked = Object.keys(data.WARBANDS).flatMap((key) => {
      const s = createWarband(data, key, null, 'Test');
      return rosterView(data, s)
        .recruit.flatMap((g) => g.units)
        .filter((u) => /<[^>]*>/.test(u.note))
        .map((u) => `${key}/${u.id}`);
    });
    expect(marked).toEqual([]);
    const goblin = rosterView(data, createWarband(data, 'orcmob', null, 'Test'))
      .recruit.flatMap((g) => g.units)
      .find((u) => u.id === 'goblin')!;
    expect(goblin.note).toContain('Not Orcs: Orcs expect little');
  });

  it('offers another man at his price, until the group or the unit is full', () => {
    let s = core.addUnit(ctx(fresh()), 'warr');
    const uid = s.models[0]!.uid;
    s = core.setModelExp(ctx(s), uid, 3);
    const group = () => rosterView(data, s).henchmen[0]!;
    expect(group().addMan).toEqual({ cost: core.henchRecruitCost(ctx(s), s.models[0]!) });
    s = core.setQty(ctx(s), uid, 5);
    expect(group().addMan).toEqual({ why: 'the group is full with 5 men' });
    expect(group().men.map((m) => m.name)).toEqual(core.memberNames(ctx(s), s.models[0]!));
    s = core.setMemberName(ctx(s), uid, 1, 'Bruno');
    expect(group().men.map((m) => m.named)).toEqual([false, true, false, false, false]);
    // a unit with a maximum: Marksmen, at most 7 in a Reikland warband
    let m = core.addUnit(ctx(fresh()), 'mark');
    const max = core.unitMax(ctx(m), core.unitDef(ctx(m), 'mark')!)!;
    m = core.setQty(ctx(m), m.models[0]!.uid, 5);
    m = core.addUnit(ctx(m), 'mark');
    m = core.setQty(ctx(m), m.models[1]!.uid, max - 5);
    expect(rosterView(data, m).henchmen[1]!.addMan).toEqual({ why: `the warband has all ${max} it may have` });
  });

  it('bounds the experience stepper: not below the start, a Hired Sword not past 14', () => {
    let s = core.addUnit(ctx(fresh()), 'capt');
    s = core.hireHS(ctx(s), 'ogre');
    const v = rosterView(data, s);
    expect(v.heroes[0]!.xp).toMatchObject({ value: 20, min: 20, max: null });
    expect(v.hires[0]!.xp).toMatchObject({ value: 0, min: 0, max: 14 });
    // a warrior below his starting experience (an old save) is not trapped
    s = core.setModelExp(ctx(s), s.models[0]!.uid, 5);
    expect(rosterView(data, s).heroes[0]!.xp).toMatchObject({ value: 5, min: 5 });
  });

  it('knows who may lead: a Hero who may, and does not yet', () => {
    let s = core.addUnit(ctx(fresh()), 'capt');
    s = core.addUnit(ctx(s), 'champ');
    const [capt, champ] = rosterView(data, s).heroes;
    expect(capt).toMatchObject({ leader: true, canLead: false });
    expect(champ).toMatchObject({ leader: false, canLead: true });
    expect(rosterView(data, core.setLeader(ctx(s), champ!.uid)).heroes.map((w) => w.leader)).toEqual([false, true]);
  });

  it('shows the worth of the warband', () => {
    const f = fixtures.find((x) => x.state.models.length > 3)!;
    expect(rosterView(data, f.state).worth).toBe(core.warbandWorth(core.ctxOf(data, editableState(data, f.state))));
  });

  it('counts the advances earned and not yet taken, so the bar can mark them', () => {
    let s = core.addUnit(ctx(fresh()), 'capt');
    s = core.addUnit(ctx(s), 'warr');
    s = core.hireHS(ctx(s), 'ogre');
    const uid = s.models[0]!.uid;
    // the Captain starts on 20: steps 24 and 28 reached make two advances waiting
    s = core.setModelExp(ctx(s), uid, 29);
    expect(rosterView(data, s).heroes[0]!.xp).toMatchObject({ owed: 2 });
    s = core.addAdvance(ctx(s), uid, 'WS');
    expect(rosterView(data, s).heroes[0]!.xp).toMatchObject({ owed: 1 });
    s = core.addAdvance(ctx(s), uid, 'I');
    expect(rosterView(data, s).heroes[0]!.xp).toMatchObject({ owed: 0 });
    expect(rosterView(data, s).heroes[0]!.advanceDue).toBe(false);
    // a Henchman group and a Hired Sword the same
    s = core.setModelExp(ctx(s), s.models[1]!.uid, 6);
    s = core.setHsExp(ctx(s), s.hired![0]!.uid, 3);
    const v = rosterView(data, s);
    expect(v.henchmen[0]!.xp).toMatchObject({ owed: 2 });
    expect(v.hires[0]!.xp).toMatchObject({ owed: 1 });
    // nothing to be taken: none owed
    expect(rosterView(data, core.addUnit(ctx(fresh()), 'capt')).heroes[0]!.xp).toMatchObject({ owed: 0 });
  });
});

describe('the row of a warrior in the list', () => {
  const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
  const fresh = () => createWarband(data, 'merc', null, 'The Grey Company');
  const band = () => {
    let s = core.addUnit(ctx(fresh()), 'capt');
    s = core.addUnit(ctx(s), 'warr');
    s = core.hireHS(ctx(s), 'ogre');
    return rosterView(data, s);
  };

  it('has his name, what he is, the whole profile and his experience', () => {
    const v = band();
    const [hero] = v.heroes;
    const row = unitRow(hero!);
    expect(row).toMatchObject({
      kind: 'hero',
      name: hero!.name,
      count: null,
      sub: null,
      exp: 20,
      ready: false,
      chipsMore: 0,
    });
    expect(row.stats.map((c) => c.key)).toEqual([...STATS]);
    expect(row.save).toBe(hero!.save);
    expect(row.xp).toBe(hero!.xp);
    // a Hero with a name of his own shows what he is
    expect(unitRow({ ...hero!, name: 'Ulrich the Grey' }).sub).toBe(hero!.type);
  });

  it('shows a group by its men and a hired one by his kind, with his save', () => {
    const v = band();
    const group = unitRow(v.henchmen[0]!);
    expect(group).toMatchObject({ kind: 'hench', count: 1, sub: 'Henchman group' });
    expect(unitRow({ ...v.henchmen[0]!, name: 'The Dogs' }).sub).toBe(`${v.henchmen[0]!.type} · group`);
    const hired = unitRow(v.hires[0]!);
    expect(hired).toMatchObject({ kind: 'hired', count: null, sub: 'Hired Sword', save: '6+', chips: [] });
    expect(unitRow({ ...v.hires[0]!, name: 'Grunt' }).sub).toBe(`Hired Sword · ${v.hires[0]!.type}`);
  });

  it('carries his equipment and special rules in one line, and says when an advance is ready', () => {
    const v = band();
    const hero = v.heroes[0]!;
    // that he leads is said by his chip, not again among what he carries (review of 25.12.2026, finding G3)
    expect(hero.rules.map((f) => f.label)).toContain('Leader');
    expect(unitRow(hero).carries).toBe(
      [...hero.equipment, ...hero.rules]
        .map((f) => f.label)
        .filter((l) => l !== 'Leader')
        .join(' · '),
    );
    expect(unitRow({ ...hero, advanceDue: true }).ready).toBe(true);
    expect(unitRow(hero).equipment).toBe(hero.equipment.map((f) => f.label).join(' · '));
    expect(unitRow(hero).special).not.toContain(hero.equipment[0]!.label);
  });

  it('a hired warrior carries his equipment, his special rules said apart from it', () => {
    const v = band();
    const hired = v.hires[0]!;
    const rules = hired.rules.map((f) => f.label).join(' · ');
    expect(hired.equipment).not.toBe('');
    expect(unitRow(hired)).toMatchObject({
      equipment: hired.equipment,
      special: rules,
      carries: [hired.equipment, rules].filter(Boolean).join(' · '),
    });
  });

  it('says that he leads once: with a chip in the list, with his rule on the opened card', () => {
    const hero = { ...band().heroes[0]!, injuries: [{ label: 'Leg Wound', tips: [] }] };
    expect(unitRow(hero).chips.map((c) => c.label)).toEqual(['Leader', 'Leg Wound']);
    expect(unitRow(hero, true).chips.map((c) => c.label)).toEqual(['Leg Wound']);
    expect(cardChips(hero).map((c) => c.label)).toEqual(['Leg Wound']);
    // without the rule among his special rules the chip stays
    expect(cardChips({ ...hero, rules: [] }).map((c) => c.label)).toEqual(['Leader', 'Leg Wound']);
  });

  it('puts what sets him apart in chips, the danger ones marked, and counts those that do not fit', () => {
    const hero = band().heroes[0]!;
    const all = {
      ...hero,
      leader: true,
      promoted: true,
      captive: 'Anna',
      missGames: 2,
      away: { text: 'Misses next 2 battles', own: true },
      retire: true,
      injuries: [{ label: 'Leg Wound', tips: [] }],
    };
    expect(unitChips(all)).toEqual([
      { label: 'Leader', tone: 'gold' },
      { label: 'Promoted', tone: 'plain' },
      { label: 'Captive of Anna', tone: 'danger' },
      { label: 'Blind: must retire', tone: 'danger' },
      { label: 'Misses next 2 battles', tone: 'danger' },
      { label: 'Leg Wound', tone: 'danger' },
    ]);
    const row = unitRow(all);
    expect(row.chips).toHaveLength(CHIPS_IN_ROW);
    expect(row.chipsMore).toBe(2);
    expect(unitChips({ ...hero, leader: false, captive: '' }).map((c) => c.label)).toEqual(['Captive']);
    expect(unitChips({ ...hero, leader: false })).toEqual([]);
    expect(
      unitChips({ ...hero, leader: false, missGames: 1, away: { text: 'Misses next battle', own: true } }).map(
        (c) => c.label,
      ),
    ).toEqual(['Misses next battle']);
    // a unit that stays behind with its master is marked less sharply than one who is hurt
    expect(
      unitChips({ ...hero, leader: false, away: { text: 'Stays behind: no Beastmaster in the warband', own: false } }),
    ).toEqual([{ label: 'Stays behind: no Beastmaster in the warband', tone: 'plain' }]);
  });
});

/* Rob, 19.10.2026: the Fallen showed only names; gold, equipment and the
   experience lost with them belong there, as in the Roster Builder. */
describe('the Fallen', () => {
  const c = (s: core.WarbandState) => core.ctxOf(data, s);
  /** A Captain, a Champion "Magda" (11 Exp, a sword bought) and three Warriors, one of them "Otto". */
  function band(): core.WarbandState {
    let s = createWarband(data, 'merc', null, 'The Grey Company');
    for (const id of ['capt', 'champ', 'warr']) s = core.addUnit(c(s), id);
    s = core.setQty(c(s), s.models[2]!.uid, 3);
    s = core.setMemberName(c(s), s.models[2]!.uid, 1, 'Otto');
    s = structuredClone(s);
    s.models[1]!.name = 'Magda';
    s.models[1]!.exp = 11;
    s.models[2]!.exp = 2;
    return s;
  }

  it('lists nothing while nobody has fallen', () => {
    const v = rosterView(data, band()).fallen;
    expect(v).toEqual({ count: 0, goldLost: 0, xpLost: 0, groups: [] });
  });

  it('groups the dead by Hero and Henchman and unit, with experience, equipment and gold lost', () => {
    let s = band();
    const champ = s.models[1]!.uid,
      warr = s.models[2]!.uid;
    s = core.killHero(c(s), champ);
    s = core.killHenchMember(c(s), warr, 0);
    s = core.killHenchMember(c(s), warr, 0); // Otto, now first of the group
    s = core.killHenchMember(c(s), warr, 0);
    const v = rosterView(data, s).fallen;
    const ctx = c(core.normalizeState(c(s)));
    expect(v.count).toBe(4);
    expect(v.goldLost).toBe(core.fallenGoldLost(ctx));
    expect(v.xpLost).toBe(core.fallenExpLost(ctx));
    expect(v.xpLost).toBe(9); // Magda earned 3 beyond her starting 8, each Warrior 2
    expect(v.groups.map((g) => [g.kind, g.unit, g.count])).toEqual([
      ['hero', 'Champion', 1],
      ['hench', 'Warrior', 3],
    ]);
    const [hero, hench] = v.groups as [(typeof v.groups)[0], (typeof v.groups)[0]];
    expect(hero.entries).toEqual([
      {
        name: 'Magda',
        count: 1,
        xp: 11,
        xpEarned: 3,
        fell: '',
        joined: '',
        battles: 0,
        equipment: core.fallenEqAgg(ctx, [ctx.s.fallen![0]!.m]),
        worth: core.fallenGoldOf(ctx, ctx.s.fallen![0]!),
        last: expect.any(Object),
      },
    ]);
    expect(hero.xpEarned).toBe(3);
    // a man with a name of his own is remembered by it; the nameless are counted together
    expect(hench.entries.map((e) => [e.name, e.count, e.xp])).toEqual([
      ['Otto', 1, 2],
      ['Warrior', 2, 2],
    ]);
    expect(hench.goldLost).toBe(hench.entries.reduce((n, e) => n + e.worth, 0));
    expect(hench.xpTotal).toBe(6);
    expect(hench.equipment).toEqual(
      core.fallenEqAgg(
        ctx,
        ctx.s.fallen!.slice(1).map((f) => f.m),
      ),
    );
  });

  /* Wish #77: a planner shows its value in place of the gold in hand, and what each model's advances would need. */
  it('a planner shows its value, no gold to run out of, and the experience its advances need', () => {
    const made = createWarband(data, 'merc', null, 'The Late Company', true);
    expect(made.planner).toBe(true);
    expect(createWarband(data, 'merc', null, 'Plain').planner).toBeUndefined();
    let s = made;
    for (const id of ['capt', 'champ', 'warr']) s = core.addUnit(core.ctxOf(data, s), id);
    const champ = s.models.find((m) => m.uid_def === 'champ')!.uid;
    for (const st of ['S', 'T', 'W'] as const) s = core.addAdvance(core.ctxOf(data, s), champ, st);
    s = { ...s, stash: { ...s.stash!, gold: 5 } };
    const v = rosterView(data, s);
    expect(v.planner).toBe(true);
    expect(v.value).toBe(core.totalSpent(core.ctxOf(data, editableState(data, s))));
    expect(v.warnings.some((w) => /Not enough gold/.test(w))).toBe(false);
    expect(v.heroes.find((h) => h.uid === champ)!.expNeeded).toBeGreaterThan(0);
    // an ordinary warband has neither
    const plain = rosterView(data, core.addUnit(core.ctxOf(data, core.newWarband(data, 'merc')), 'capt'));
    expect(plain.planner).toBe(false);
    expect(plain.heroes[0]!.expNeeded).toBeNull();
  });
});

const ctx = (s: core.WarbandState) => core.ctxOf(data, s);

describe('the size bonus of a Halfling Scout stands apart from the maximum (#82)', () => {
  it('the maximum is the warband’s own, the bonus is named, the sum still limits', () => {
    const s = core.addUnit(ctx(core.newWarband(data, 'wh')), 'capt');
    const plain = rosterView(data, s);
    expect(plain).toMatchObject({ maxModels: 12, maxBonus: 0 });
    const scout = rosterView(data, core.hireHS(ctx(s), 'halfling'));
    expect(scout).toMatchObject({ maxModels: 13, maxBonus: 1 });
  });

  it('a house rule that sets the maximum names no bonus', () => {
    let s = core.addUnit(ctx(core.newWarband(data, 'wh')), 'capt');
    s = core.hireHS(ctx(s), 'halfling');
    s = core.setHouseNum(ctx(s), 'max', 10);
    expect(rosterView(data, s)).toMatchObject({ maxModels: 10, maxBonus: 0 });
  });
});

describe('the roster lists its units in the order of the recruit list (#140)', () => {
  it('a Captain recruited last still stands above the Heroes who came before him, and the groups follow the list too', () => {
    let s = core.newWarband(data, 'merc');
    for (const id of ['young', 'capt', 'champ', 'warr', 'marks']) s = core.addUnit(ctx(s), id);
    const v = rosterView(data, s);
    const order = core.warbandDef(ctx(s))!.units.map((u) => u.id);
    const sorted = (ids: string[]) => [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const heroes = v.heroes.map((h) => s.models.find((m) => m.uid === h.uid)!.uid_def);
    expect(heroes).toEqual(sorted(heroes));
    expect(heroes[0]).toBe('capt');
    const hench = v.henchmen.map((h) => s.models.find((m) => m.uid === h.uid)!.uid_def);
    expect(hench).toEqual(sorted(hench));
  });
});

describe('the battles a warrior has fought (#166)', () => {
  it('stand in the views of a warrior, a group and a Hired Sword, 0 before the first one', () => {
    let s = core.newWarband(data, 'merc');
    s = core.addUnit(ctx(s), 'capt');
    s = core.hireHS(ctx(s), 'ogre');
    s = structuredClone(s);
    expect(rosterView(data, s).heroes[0]!.battles).toBe(0);
    s = structuredClone(s); // the view froze it
    s.models[0]!.battles = 3;
    s.hired![0]!.battles = 2;
    const v = rosterView(data, s);
    expect(v.heroes[0]!.battles).toBe(3);
    expect(v.hires[0]!.battles).toBe(2);
  });
});

describe('a Prospect while a Hero has fallen (wish)', () => {
  const c = (s: core.WarbandState) => core.ctxOf(data, s);
  const reavers = () => {
    let s = createWarband(data, 'reavers', null, '');
    for (const id of ['conqueror', 'prospect']) s = core.addUnit(c(s), id);
    return s;
  };
  const prospect = (s: core.WarbandState) => rosterView(data, s).henchmen.find((h) => h.type === 'Prospect')!;

  it('can take a place only once a Hero has fallen, and says so in a chip of its own', () => {
    let s = reavers();
    expect(prospect(s).takePlace).toBe(false);
    expect(unitChips(prospect(s)).map((x) => x.label)).not.toContain("Can take a fallen Hero's place");
    s = core.killHero(c(s), s.models.find((m) => m.uid_def === 'conqueror')!.uid);
    expect(prospect(s).takePlace).toBe(true);
    expect(unitChips(prospect(s))[0]).toEqual({ label: "Can take a fallen Hero's place", tone: 'gold' });
  });

  it('is not offered to the others, and not once the place is taken', () => {
    let s = reavers();
    s = core.addUnit(c(s), 'slayer');
    s = core.killHero(c(s), s.models.find((m) => m.uid_def === 'conqueror')!.uid);
    expect(rosterView(data, s).heroes.every((h) => !h.takePlace)).toBe(true);
    s = core.promoteProspect(c(s), s.models.find((m) => m.uid_def === 'prospect')!.uid, s.fallen![0]!.id!);
    s = core.addUnit(c(s), 'prospect');
    expect(prospect(s).takePlace).toBe(false);
  });
});

describe("the Fallen when a Prospect took a Hero's place", () => {
  const c = (s: core.WarbandState) => core.ctxOf(data, s);
  function band(): core.WarbandState {
    let s = createWarband(data, 'reavers', null, '');
    for (const id of ['conqueror', 'prospect']) s = core.addUnit(c(s), id);
    s = core.setEqQty(c(s), s.models.find((m) => m.uid_def === 'conqueror')!.uid, 'Schwert', 1);
    s = core.killHero(c(s), s.models.find((m) => m.uid_def === 'conqueror')!.uid);
    return s;
  }

  it('lists the gear of a Hero nobody took over, as before', () => {
    const e = rosterView(data, band()).fallen.groups[0]!.entries[0]!;
    expect(e.equipment).toContain('Sword');
    expect(e.equipment).toContain('Masterwork Heavy Armour');
    expect(e.passedOn).toBeUndefined();
  });

  it('does not list the gear as lost once he has an heir: it says who has it, and counts only the Hero', () => {
    let s = band();
    s = core.promoteProspect(c(s), s.models.find((m) => m.uid_def === 'prospect')!.uid, s.fallen![0]!.id!);
    const v = rosterView(data, s).fallen;
    const g = v.groups[0]!;
    expect(g.entries[0]!.equipment).toEqual([]);
    expect(g.entries[0]!.passedOn).toBe('Conqueror');
    expect(g.equipment).toEqual([]);
    expect(v.goldLost).toBe(core.fallenGoldLost(c(s)));
    expect(g.entries[0]!.worth).toBe(core.fallenGoldOf(c(s), s.fallen![0]!));
  });
});

describe('the last stats and skills of a fallen model (wish)', () => {
  const c = (s: core.WarbandState) => core.ctxOf(data, s);
  it('shows the profile as it stood and the skills he had, for a Hero and for a named henchman, not for the nameless counted together', () => {
    let s = createWarband(data, 'merc', null, 'The Grey Company');
    for (const id of ['capt', 'warr']) s = core.addUnit(c(s), id);
    s = core.setQty(c(s), s.models[1]!.uid, 2);
    s = core.setMemberName(c(s), s.models[1]!.uid, 0, 'Otto');
    const capt = s.models[0]!.uid;
    s = core.addAdvance(c(s), capt, 'WS');
    const skill = data.SKILLLISTS.combat!.skills[0]![0];
    s = structuredClone(s);
    s.models[0]!.skills = [skill];
    s = core.killHero(c(s), capt);
    s = core.killHenchMember(c(s), s.models[0]!.uid, 0); // Otto
    s = core.killHenchMember(c(s), s.models[0]!.uid, 0); // the other, nameless
    const [hero, hench] = rosterView(data, s).fallen.groups as [FallenGroup, FallenGroup];
    const last = hero.entries[0]!.last!;
    const base = data.WARBANDS.merc!.units.find((u) => u.id === 'capt')!.profile!;
    expect(last.stats.map((x) => x.key)).toEqual(['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'Ld']);
    expect(last.stats.find((x) => x.key === 'WS')).toMatchObject({
      value: String((base.WS as number) + 1),
      changed: true,
    });
    expect(last.skills).toEqual([skill]);
    expect(hench.entries.find((e) => e.name === 'Otto')!.last).toBeDefined();
    expect(hench.entries.find((e) => e.name === 'Warrior')!.last).toBeUndefined();
  });
});

describe("a Prospect who took a fallen Hero's place (profile marks)", () => {
  const ctx = (s: core.WarbandState) => core.ctxOf(data, s);
  /** A Conqueror falls and the Prospect takes his place; the Prospect had made one Strength advance as a henchman. */
  function promoted(adv: boolean): core.WarbandState {
    let s = createWarband(data, 'reavers', null, '');
    for (const id of ['conqueror', 'prospect']) s = core.addUnit(ctx(s), id);
    if (adv) s = core.addAdvance(ctx(s), s.models.find((m) => m.uid_def === 'prospect')!.uid, 'S');
    s = core.killHero(ctx(s), s.models.find((m) => m.uid_def === 'conqueror')!.uid);
    return core.promoteProspect(ctx(s), s.models.find((m) => m.uid_def === 'prospect')!.uid, s.fallen![0]!.id!);
  }
  const changed = (s: core.WarbandState) =>
    rosterView(data, s)
      .heroes.find((h) => h.type === 'Conqueror')!
      .stats.filter((c) => c.changed)
      .map((c) => c.key);

  it("marks nothing while his profile is the one he started with, though it differs from the Conqueror's", () => {
    expect(changed(promoted(false))).toEqual([]);
  });

  it("marks only what changed from the Prospect's starting profile", () => {
    expect(changed(promoted(true))).toEqual(['S']);
  });
});

describe('stats that differ from the starting profile are marked better or worse', () => {
  const c = (s: core.WarbandState) => core.ctxOf(data, s);
  const tones = (s: core.WarbandState) =>
    Object.fromEntries(
      rosterView(data, s)
        .heroes[0]!.stats.filter((x) => x.changed)
        .map((x) => [x.key, x.tone]),
    );

  it('marks an advance as better', () => {
    let s = createWarband(data, 'merc', null, 'The Grey Company');
    s = core.addUnit(c(s), 'capt');
    s = core.addAdvance(c(s), s.models[0]!.uid, 'WS');
    expect(tones(s)).toEqual({ WS: 'better' });
  });

  it('marks what an injury took away as worse, next to an advance that is better', () => {
    let s = createWarband(data, 'merc', null, 'The Grey Company');
    s = core.addUnit(c(s), 'capt');
    s = core.addAdvance(c(s), s.models[0]!.uid, 'S');
    s = structuredClone(s);
    s.models[0]!.inj = [{ code: '22', name: 'Leg Wound', mod: { M: -1 } }];
    expect(tones(s)).toEqual({ S: 'better', M: 'worse' });
  });

  it('marks nothing when the stats are as they started, and a stat below the Hero\'s own is not "worse" for a promoted Prospect', () => {
    let s = createWarband(data, 'reavers', null, '');
    for (const id of ['conqueror', 'prospect']) s = core.addUnit(c(s), id);
    s = core.killHero(c(s), s.models.find((m) => m.uid_def === 'conqueror')!.uid);
    s = core.promoteProspect(c(s), s.models.find((m) => m.uid_def === 'prospect')!.uid, s.fallen![0]!.id!);
    expect(rosterView(data, s).heroes[0]!.stats.every((x) => !x.changed && x.tone == null)).toBe(true);
  });
});

describe('a Hero who may be made a Wizard for gold (#199)', () => {
  const c = (s: core.WarbandState) => core.ctxOf(data, s);
  const shadow = (s: core.WarbandState) => rosterView(data, s).heroes.find((h) => h.type === 'Jungle Shadow')!;
  it('offers it with its price, shows no spells until he is one, and then the Lesser Magic and no Light Armour', () => {
    let s = createWarband(data, 'reavers', null, '');
    s = core.addUnit(c(s), 'shadow');
    expect(shadow(s).wizard).toEqual({ cost: 30, on: false });
    expect(shadow(s).lore).toBeNull();
    expect(shadow(s).equipment.map((f) => f.label)).toContain('Light Armour');
    s = core.setWizard(c(s), s.models[0]!.uid, true);
    expect(shadow(s).wizard).toEqual({ cost: 30, on: true });
    expect(shadow(s).lore?.name).toBe('Lesser Magic');
    expect(shadow(s).equipment.map((f) => f.label)).not.toContain('Light Armour');
  });

  it('is not offered to a Hero without the option', () => {
    let s = createWarband(data, 'reavers', null, '');
    s = core.addUnit(c(s), 'conqueror');
    expect(rosterView(data, s).heroes[0]!.wizard).toBeNull();
  });
});

/* Wish of 9.11.2026: a unit that misses a battle, or stays behind with its master, is marked in its row, and counts in the rating all the same. */
describe('who stays out of the next battle, in the view', () => {
  const dark = () => {
    let s = createWarband(data, 'darkelves', null, 'The Black Ark');
    for (const u of ['highborn', 'beastmaster', 'coldone']) s = core.addUnit(core.ctxOf(data, s), u);
    return s;
  };
  const named = (v: ReturnType<typeof rosterView>, type: string) =>
    [...v.heroes, ...v.henchmen].find((w) => w.type === type)!;

  it('says nothing of a unit that takes part', () => {
    const v = rosterView(data, dark());
    expect(named(v, 'Beastmaster').away).toBeNull();
    expect(unitRow(named(v, 'Cold One Beasthound')).away).toBe(false);
  });

  it('marks the Beastmaster who misses a battle and the Beasthounds that stay behind with him', () => {
    const s0 = dark();
    const s = core.setParticipation(core.ctxOf(data, s0), s0.models.find((m) => m.uid_def === 'beastmaster')!.uid, {
      miss: 1,
    });
    const v = rosterView(data, s);
    expect(named(v, 'Beastmaster').away).toEqual({ text: 'Misses next battle', own: true });
    expect(named(v, 'Cold One Beasthound').away).toEqual({
      text: 'Stays behind: the Beastmaster misses the battle',
      own: false,
    });
    expect(unitRow(named(v, 'Cold One Beasthound')).away).toBe(true);
    expect(unitChips(named(v, 'Beastmaster'))[0]).toEqual({ label: 'Misses next battle', tone: 'danger' });
  });

  it('shows a rating that does not change for it', () => {
    const s0 = dark();
    const s = core.setParticipation(core.ctxOf(data, s0), s0.models.find((m) => m.uid_def === 'beastmaster')!.uid, {
      miss: 3,
      sitsOut: true,
    });
    expect(rosterView(data, s).rating).toBe(rosterView(data, s0).rating);
  });
});

/* The English screens showed the race names of the old app, in German: "Racial maximum · Mensch" (B14). */
describe('the race of the maximums is named in English (B14)', () => {
  const men = () => core.addUnit(core.ctxOf(data, createWarband(data, 'merc', null, 'The Grey Company')), 'capt');

  it('for a warrior, a Hired Sword and a Chosen of Chaos', () => {
    expect(rosterView(data, men()).heroes[0]!.max?.label).toBe('Human');
    const s = structuredClone(core.hireHS(core.ctxOf(data, men()), 'trollslayer'));
    expect(rosterView(data, s).hires[0]!.max?.label).toBe('Dwarf');
    const chosen = structuredClone(s);
    chosen.models[0]!.skills = ['Chosen of Chaos'];
    expect(rosterView(data, chosen).heroes[0]!.max?.label).toBe('Chaos Warrior');
  });
});
