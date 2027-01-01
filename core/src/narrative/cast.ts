/* The cast of a battle for the AI pack (concept 4.10): who stood on the field, as a writer needs him – what he is, what he bears, what he
   carries from earlier battles, his record – and what became of each who went out of action. Read from a warband's own state, the version
   marked after the battle; nothing here is asked of a player. Pure. */
import type { GameData, HireEntry } from '../data/types.ts';
import type { Casualty, FallenRecord, HireRecord, Injury, Model, WarbandState } from '../state/types.ts';
import { characterTimeline } from '../campaign/analysis.ts';
import { joinedAfterBattle, satOutBattle } from '../campaign/postbattle.ts';
import { effectRulesFor, eqDisplayParts, injModText, mutEN, rareDisplayParts } from '../export/rulesText.ts';
import { rolledValue } from '../rules/casualties.ts';
import { ctxOf, type Ctx } from '../rules/context.ts';
import { isHeroModel } from '../rules/costs.ts';
import { hsChosenEq, hsEqParts, hsEquipOn, hsPersona } from '../rules/hire.ts';
import { spellLabel, unitDef } from '../rules/lookup.ts';
import { casterLore, isLeaderModel, leaderUid, memberCount, memberName, memberNamed } from '../rules/profile.ts';
import { profileOf } from './story.ts';

/** One warrior or group of a warband in a battle. */
export interface CastRow {
  uid: number | string;
  /** As the roster names him; a group "Name (n men)". */
  name: string;
  /** "Magister · leader · Hero" */
  what: string;
  /** "2× Sword, Heavy Armour · wizard (Chaos Rituals: Dark Blood)" */
  arms: string;
  /** Lasting injuries and effects, with what they do. */
  carries: string;
  /** "3rd battle · 1 put out of action · down once" */
  record: string;
  /** The names of his profile, where it has any. */
  canon?: { de: string; en: string };
  /** How many men of this row still go by their unit's name. */
  unnamed: number;
  /** His name (a group's without its men), where this was his first battle. */
  first?: string;
}

/** The longest text of the column "Arms and gifts". */
const ARMS_MAX = 120;

const dots = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const nth = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
};
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** The same thing twice is told once: "2× Sword". */
const tally = (list: string[]) =>
  [...new Set(list)].map((x) => {
    const n = list.filter((y) => y === x).length;
    return n > 1 ? `${n}× ${x}` : x;
  });
const short = (s: string) => (s.length > ARMS_MAX ? `${s.slice(0, ARMS_MAX).trimEnd()}…` : s);

/** What a caster is, with what he knows: prayers and runes are no wizardry. */
function magicText(lore: string | undefined, spells: string[]): string {
  const known = [lore, spells.join(', ')].filter(Boolean).join(': ');
  if (/Prayers|Blessings|Rites|Runes/.test(lore ?? '')) return known;
  return known ? `wizard (${known})` : 'wizard';
}

function injuryText(ctx: Ctx, j: Injury): string {
  // the one injury whose own name says more than the chart's: whom he hates
  const own = j.code === '56' && j.name && j.name !== ctx.data.INJEN['56'] ? j.name : null;
  return `${own ?? (ctx.data.INJEN[String(j.code)] || j.name || 'an injury')}${injModText(j)}`;
}

const canonOf = (x: Record<string, unknown>): CastRow['canon'] => {
  const p = x.profile as { name_de?: string; name_en?: string } | undefined;
  const de = (p?.name_de ?? '').trim();
  const en = (p?.name_en ?? '').trim();
  return de || en ? { de, en } : undefined;
};

/** The record in words. `battles`: null where the count does not belong to this battle; `soFar`: of no battle, but up to now. */
function recordText(o: { battles: number | null; put: number; down: number; note?: string; soFar?: boolean }): string {
  return dots([
    o.battles && o.soFar
      ? `${o.battles} battle${o.battles === 1 ? '' : 's'}`
      : o.battles && !o.note?.startsWith('sat')
        ? `${nth(o.battles)} battle`
        : null,
    o.put > 0 && `${o.put} put out of action`,
    o.down > 0 && `down ${times(o.down)}`,
    o.note,
  ]);
}

/** Whose profile holds something (the uids as `CastRow.uid` has them): what a chapter can draw on beyond the numbers. */
export function profiled(s: WarbandState): Set<number | string> {
  const told = (who: object) => Object.keys(profileOf(who)).some((k) => k !== 'faction_id');
  return new Set(
    [...s.models, ...(s.fallen ?? []).map((f) => f.m), ...(s.hired ?? []), ...(s.dp ?? [])]
      .filter((x) => x && told(x))
      .map((x) => x.uid),
  );
}

/** The entry of the Fallen a casualty of ours belongs to. */
export const fallenOf = (s: WarbandState, c: Casualty): FallenRecord | undefined =>
  (s.fallen ?? []).find(
    (f) => (f.casualtyId != null && f.casualtyId === c.id) || (f.id != null && f.id === c.fallenRef),
  );

/** Who stood in the battle of this round, as this state of the warband has him: Heroes, Henchmen, Hired Swords, Dramatis Personae, then who
    fell in it. Who sat it out or joined after it stays in the list, and says so. `null` for no battle: who is in the warband as it is,
    with all he has done so far; its dead are `obituaries` (facts.ts). */
export function castOf(data: GameData, s: WarbandState, round: number | null): CastRow[] {
  const ctx = ctxOf(data, s);
  const soFar = round === null;
  const upTo = round ?? Infinity;
  const cas = (s.campaign?.casualties ?? []).filter((c) => Number(c.round) <= upTo);
  // the counters run on: in a state of another stage they tell of another battle
  const atRound = soFar || (Number(s.campaign?.round) || 0) === round;
  const count = (n: unknown) => (atRound ? Number(n) || null : null);
  const joined = soFar ? () => false : joinedAfterBattle(ctx, round);

  const modelRow = (m: Model, fell?: { hero: boolean; name: string; note: string }): CastRow => {
    const def = unitDef(ctx, m.uid_def);
    const unit = def?.name ?? m.uid_def;
    const hero = fell?.hero ?? isHeroModel(ctx, m);
    const men = hero ? 1 : memberCount(m);
    const named = men > 1 ? Array.from({ length: men }, (_, i) => i).filter((i) => memberNamed(m, i)) : [];
    // a group of one is the man himself, by his own name or his number
    const lone = men === 1 && !hero;
    const own = fell?.name || (lone && (memberNamed(m, 0) || !m.name) ? memberName(ctx, m, 0) : m.name || unit);
    const plain = !(lone && memberNamed(m, 0)) && (!m.name || m.name === unit);
    const lore = casterLore(ctx, m);
    const spells = (m.spells ?? []).map((x) => spellLabel(x.name));
    // one man of a group is known by his name; anybody else by his uid
    const mine = (c: Casualty['victim']) => c.uid === m.uid && (!fell || fell.hero || c.name === fell.name);
    const events = characterTimeline(ctx, m.uid).events.filter((e) => Number(e.round) <= upTo);
    const put = fell ? cas.filter((c) => mine(c.attacker)).length : events.filter((e) => e.type === 'kill').length;
    const down = fell ? cas.filter((c) => mine(c.victim)).length : events.filter((e) => e.type === 'suffered').length;
    const note =
      fell?.note ??
      (!soFar && satOutBattle(s, m, round)
        ? 'sat this battle out'
        : joined(m.uid) && !m.battles
          ? 'joined after this battle'
          : undefined);
    const canon = canonOf(m);
    return {
      uid: m.uid,
      name:
        men > 1
          ? `${own} (${men} men${named.length ? `, among them ${named.map((i) => memberName(ctx, m, i)).join(', ')}` : ''})`
          : own,
      what: dots([
        unit,
        !fell && isLeaderModel(ctx, m) && 'leader',
        def?.vehicle ? 'vehicle' : hero ? 'Hero' : 'Henchmen',
        m.promoted && 'promoted',
      ]),
      arms: short(
        dots([
          tally([...eqDisplayParts(ctx, m), ...rareDisplayParts(ctx, m)]).join(', '),
          (m.skills ?? []).join(', '),
          (lore || spells.length > 0) && magicText(lore ? data.SPELLS[lore]?.name : undefined, spells),
          tally((m.mut ?? []).map((x) => mutEN(data, x))).join(', '),
        ]),
      ),
      carries: dots([
        ...(m.inj ?? []).map((j) => injuryText(ctx, j)),
        ...effectRulesFor(ctx, m, m).map(([name]) => name),
      ]),
      record: recordText({ battles: count(m.battles), put, down, note, soFar }),
      ...(!soFar && count(m.battles) === 1 && !note?.startsWith('sat') ? { first: own } : {}),
      ...(canon ? { canon } : {}),
      unnamed: canon || def?.vehicle || !plain ? 0 : men - named.length,
    };
  };

  const hireRow = (rec: HireRecord, kind: 'hs' | 'dp'): CastRow => {
    const e: HireEntry | undefined = kind === 'hs' ? data.HIREDSWORDS[rec.key] : data.DRAMATIS[rec.key];
    const unit = (e && hsPersona(ctx, rec, e)?.name) || e?.name || rec.key;
    const spells = (rec.spells ?? []).map((x) => spellLabel(x.name));
    const lore = typeof e?.magic === 'string' ? data.SPELLS[e.magic]?.name : undefined;
    const gear = [hsChosenEq(ctx, rec, e), ...(hsEquipOn(ctx) ? hsEqParts(ctx, rec) : [])]
      .filter(Boolean)
      .join(', ')
      .replace(/<[^>]+>/g, '');
    const canon = canonOf(rec);
    const name = rec.name || unit;
    return {
      uid: rec.uid,
      name,
      what: dots([unit, kind === 'hs' ? 'Hired Sword' : 'Dramatis Persona']),
      arms: short(
        dots([
          gear || 'his own arms',
          (rec.skills ?? []).join(', '),
          (lore || spells.length > 0) && magicText(lore, spells),
        ]),
      ),
      carries: dots([...(rec.inj ?? []).map((j) => injuryText(ctx, j)), ...effectRulesFor(ctx, rec).map(([n]) => n)]),
      record: recordText({
        battles: count(rec.battles),
        put: cas.filter((c) => c.attacker.hireUid === rec.uid).length,
        down: cas.filter((c) => c.victim.hireUid === rec.uid).length,
        ...(joined(rec.uid, rec.key) && !rec.battles ? { note: 'joined after this battle' } : {}),
        soFar,
      }),
      ...(!soFar && count(rec.battles) === 1 ? { first: name } : {}),
      ...(canon ? { canon } : {}),
      // a Dramatis Persona goes by a name of his own
      unnamed: kind === 'hs' && !canon && name === unit ? 1 : 0,
    };
  };

  const dead = cas.filter((c) => Number(c.round) === round && c.result === 'dead');
  const fallen = dead.flatMap((c): CastRow[] => {
    const f = fallenOf(s, c);
    const note = c.code === '61' ? 'captured in this battle, never returned' : 'fell in this battle';
    if (f) {
      const hero = f.kind === 'hero';
      return [modelRow(f.m, { hero, name: hero ? '' : c.victim.name, note })];
    }
    const hireUid = c.victim.hireUid;
    if (typeof hireUid !== 'string' || (s.hired ?? []).some((h) => h.uid === hireUid)) return [];
    // a slain Hired Sword leaves only the chronicle's line, which names his entry
    const key = (s.campaign?.log ?? []).find(
      (e) => e.type === 'death' && Number(e.round) === round && e.data?.hire && e.data.name === c.victim.name,
    )?.data?.hire;
    const unit = data.HIREDSWORDS[String(key)]?.name;
    return [
      {
        uid: hireUid,
        name: c.victim.name,
        what: dots([unit, 'Hired Sword']),
        arms: '',
        carries: '',
        record: recordText({
          battles: null,
          put: cas.filter((x) => x.attacker.hireUid === hireUid).length,
          down: cas.filter((x) => x.victim.hireUid === hireUid).length,
          note,
        }),
        unnamed: c.victim.name === unit ? 1 : 0,
      },
    ];
  });

  const heroes = s.models.filter((m) => isHeroModel(ctx, m));
  return [
    ...heroes.map((m) => modelRow(m)),
    ...s.models.filter((m) => !heroes.includes(m)).map((m) => modelRow(m)),
    ...(s.hired ?? []).map((h) => hireRow(h, 'hs')),
    ...(s.dp ?? []).map((h) => hireRow(h, 'dp')),
    ...fallen,
  ];
}

/** Who leads the warband in this state, by the name the roster has; '' for nobody. */
export function leaderName(data: GameData, s: WarbandState): string {
  const ctx = ctxOf(data, s);
  const uid = leaderUid(ctx);
  const m = uid == null ? undefined : s.models.find((x) => x.uid === uid);
  return m ? m.name || unitDef(ctx, m.uid_def)?.name || '' : '';
}

/* ---- what became of a casualty ---- */

/** "Deep Wound: misses 2 games" as "Deep Wound (misses 2 games)", the results of Multiple Injuries one after the other. */
function detailText(detail: string): string {
  const one = (t: string) => t.replace(/^([^:]+): (?!Full Recovery)(.+)$/, '$1 ($2)');
  const more = /^Multiple Injuries: (.*)$/.exec(detail);
  if (!more) return one(detail);
  // a lost pit fight has a semicolon of its own
  return `Multiple Injuries: ${more[1]!
    .split(/; (?!then )/)
    .map(one)
    .join(', ')}`;
}

/** What a casualty record says became of him: "61 – Captured, then ransomed for 40 gc", "4 – fought on", "not rolled yet". */
export function outcomeText(c: Casualty): string {
  if (c.result === 'pending') return 'not rolled yet';
  const hench = c.injury ? 'd6' in (c.injury as object) : /^(1-2|3-6)$/.test(c.code ?? '');
  const words =
    c.result === 'dead' && (!c.detail || /^dead$/i.test(c.detail))
      ? 'dead'
      : c.result === 'recovered' && (hench || !c.detail)
        ? 'fought on'
        : detailText(c.detail || (c.result === 'injured' ? 'injured' : c.result));
  const roll = rolledValue(c);
  return roll && roll !== 'D6' ? `${roll} – ${words}` : words;
}

/** What became of the victims of a battle, in the order given, from their own warband's records of it. `battleId`: the server's.
    '–' where nothing is ever rolled: nobody of the roster, or a Dramatis Persona. */
export function casualtyOutcomes(
  s: WarbandState,
  battleId: string,
  victims: readonly { uid?: number | null; name: string }[],
): string[] {
  const local = (s.campaign?.battles ?? []).find((b) => b.serverId === battleId);
  if (!local) return victims.map(() => 'not rolled yet');
  const left = (s.campaign?.casualties ?? []).filter(
    (c) => c.battleId === local.id && (c.victim.uid != null || typeof c.victim.hireUid === 'string'),
  );
  const take = (is: (c: Casualty) => boolean): Casualty | null => {
    const i = left.findIndex(is);
    return i < 0 ? null : left.splice(i, 1)[0]!;
  };
  // by name first: several men of one group can be down
  const exact = victims.map((v) => take((c) => c.victim.name === v.name && (c.victim.uid ?? null) === (v.uid ?? null)));
  const found = exact.map((c, i) => {
    const v = victims[i]!;
    return c ?? (v.uid == null ? null : take((x) => x.victim.uid === v.uid));
  });
  return found.map((c) => {
    if (!c) return '–';
    const persona = (s.dp ?? []).some((h) => h.uid === c.victim.hireUid);
    return persona && c.result === 'pending' ? '–' : outcomeText(c);
  });
}
