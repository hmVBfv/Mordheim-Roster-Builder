/* The opened warrior, as the roster mockup draws it (docs/ui.md §3, Rob,
   18.10.2026): everything the old ⋯ menu hid is a section here – profile and
   experience with their buttons, equipment, skills and injuries, the name and
   what leaves him. On a phone the sections sit behind four tabs under his
   row; from the width of a desktop they all stand in the pane beside the
   list. Without `acts` it only reads (another player's warband, the printout). */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowIcon, IconEdit } from '../ui/icons.tsx';
import { RuleWords } from '../ui/RuleWords.tsx';
import type { Gone, Quick } from '../ui/swipe/quick.ts';
import { SwipeRow } from '../ui/swipe/SwipeRow.tsx';
import { TipWord } from '../ui/Tip.tsx';
import ui from '../ui/ui.module.css';
import type { Taken } from './advance.ts';
import { ChipView, statClass, xpNote } from './Bits.tsx';
import type { Tip } from './tips.ts';
import {
  cardChips,
  isWarrior,
  type Fact,
  type HireView,
  type MaxLine,
  type StatCell,
  type WarriorView,
  type XpView,
} from './view.ts';
import controlsCss from './Controls.module.css';
import bitsCss from './Bits.module.css';
import rowCss from './Row.module.css';
import detailCss from './Detail.module.css';
import fxCss from './Effects.module.css';

export type TabId = 'overview' | 'gear' | 'skills' | 'story';
export const TAB_LABEL: Record<TabId, string> = {
  overview: 'Overview',
  gear: 'Gear',
  skills: 'Skills & injuries',
  story: 'Story & more',
};

/** The tabs of a phone: a hired one carries nothing of his own to manage. */
export const tabsFor = (u: WarriorView | HireView): TabId[] =>
  isWarrior(u) ? ['overview', 'gear', 'skills', 'story'] : ['overview', 'skills', 'story'];

export interface UnitActs {
  /** Experience one point at a time, and set at once. */
  xp(delta: number): void;
  setXp(): void;
  advance(): void;
  injury(): void;
  /** Lasting effects (Nurgle's Rot, a curse): add one, take one off, roll the one that is due. */
  addEffect?(): void;
  removeEffect?(id: number): void;
  rollEffect?(lineId: string): void;
  /** Held captive: how it ended. */
  captive?(): void;
  /** Another man in the group, or why not (the view says). */
  addMan?(): void;
  man?(i: number): void;
  /** Lets this man of a group go, without the sheet. */
  dismissMan?(i: number): void;
  /** What the gestures of his row call (ui/swipe/); each is an action of a button too. */
  quick?: { more?: Quick; less?: Quick; gone?: Gone; menu?: Quick[] };
  lead?(): void;
  /** His own list while the warband is founded, the Trading Post after his first battle. */
  equipSheet?(): void;
  equipLink?: string;
  rename(value: string): void;
  /** Puts the count of his battles up or down by one (#166); only where a campaign counts them. */
  battles?(delta: number): void;
  /** Opens the sheet to name him (the pencil beside his name). */
  editName(): void;
  /** The name of the field: "Name of this Mercenary Captain" or "Name of the group". */
  nameLabel: string;
  /** What the field shows: empty when he goes by his type. */
  nameValue: string;
  story: string;
  card: string;
  /** What he has taken, to correct (stat advances are listed; skills and spells are on their own lines). */
  taken: Taken | null;
  correctTaken?(): void;
  correctInjuries?(): void;
  /** Marks him as missing the next N battles (0: takes part) and/or staying out until switched back. */
  participation?(v: { miss: number; sitsOut: boolean }): void;
  /** Chooses one of the spells he starts with (#81), by its name in the data. */
  learnSpell?(name: string): void;
  /** Mutations and the Mark: one button each. */
  chaos: {
    label: string;
    run: () => void;
    /** Greyed out, with `tips` beside it saying what is asked (an upgrade that waits for experience). */ disabled?: boolean;
    tips?: Tip[];
    why?: string;
  }[];
  outOfAction?(): void;
  leave: { label: string; run: () => void };
}

function Stats({ cells, save, max }: { cells: StatCell[]; save: string; max?: MaxLine | null }) {
  return (
    <>
      <table className={bitsCss.prof}>
        <thead>
          <tr>
            {cells.map((c) => (
              <th key={c.key} scope="col">
                {c.key}
              </th>
            ))}
            <th scope="col">Sv</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            {cells.map((c) => (
              <td key={c.key} className={statClass(c)}>
                {c.value}
              </td>
            ))}
            <td className={statClass({ value: save })}>{save}</td>
          </tr>
          {max && (
            <tr className={bitsCss.profMax} aria-label={`Racial maximum (${max.label})`}>
              {max.cells.map((v, i) => (
                <td key={cells[i]?.key ?? i}>{v}</td>
              ))}
              <td />
            </tr>
          )}
        </tbody>
      </table>
      {max && <small className={bitsCss.profMaxNote}>Racial maximum · {max.label}</small>}
    </>
  );
}

const STEP_WORD = { base: 'before his start', on: 'reached', next: 'next', open: '' } as const;
const STEP_CLASS = {
  base: detailCss.stepBase,
  on: detailCss.stepOn,
  next: detailCss.stepNext,
  open: undefined,
} as const;

/* Every step of the track framed with its number, those below the starting
   experience dashed, those reached filled (an advance still to be taken in
   gold), the next one marked – as the Roster Builder draws it. */
function Steps({ xp }: { xp: XpView }) {
  const reached = xp.steps.filter((s) => s.state === 'on').length;
  let seen = 0;
  return (
    <ol className={detailCss.steps} aria-label="Experience steps">
      {xp.steps.map((s) => {
        if (s.state === 'on') seen++;
        const due = s.state === 'on' && seen > reached - xp.owed;
        return (
          <li key={s.at} className={due ? detailCss.stepDue : STEP_CLASS[s.state]}>
            {s.at}
            {STEP_WORD[s.state] && <span className="visually-hidden"> {STEP_WORD[s.state]}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Section({ title, side, children }: { title: string; side?: string; children: ReactNode }) {
  return (
    <section className={detailCss.sec}>
      <h3>
        {title}
        {side && <span>{side}</span>}
      </h3>
      {children}
    </section>
  );
}

/* Each word that names a rule opens its bubble. */
function Facts({ items, empty, chips }: { items: Fact[]; empty?: string; chips?: boolean }) {
  if (!items.length) return empty ? <p className={detailCss.empty}>{empty}</p> : null;
  return (
    <ul className={chips ? detailCss.chipList : detailCss.lines}>
      {items.map((f, i) => (
        <li key={i}>
          <TipWord label={f.label} tips={f.tips} />
        </li>
      ))}
    </ul>
  );
}

function Stepper({ xp, who, group, acts }: { xp: XpView; who: string; group: boolean; acts: UnitActs }) {
  return (
    <span className={controlsCss.stepper}>
      <button
        type="button"
        aria-label={`One experience less for ${who}`}
        disabled={xp.value <= xp.min}
        onClick={() => acts.xp(-1)}
      >
        −
      </button>
      <button
        type="button"
        className={controlsCss.stepValue}
        aria-label={`Experience of ${who}: ${xp.value}. Set it`}
        onClick={acts.setXp}
      >
        <span aria-live="polite" aria-atomic="true">
          Exp <b>{xp.value}</b>
          {group ? ' (group)' : ''}
        </span>
      </button>
      <button
        type="button"
        aria-label={`One experience more for ${who}`}
        disabled={xp.max != null && xp.value >= xp.max}
        onClick={() => acts.xp(1)}
      >
        +
      </button>
    </span>
  );
}

/** Whether he takes part in the next battle: what it says, and – where he can be edited – three buttons and a count, small enough for a phone. */
function NextBattles({ w, acts }: { w: WarriorView; acts?: UnitActs }) {
  const set = acts?.participation;
  const mode = w.sitsOut ? 'until' : w.missGames > 0 ? 'count' : 'takes';
  return (
    <Section title="Next battles">
      <p className={detailCss.plain} aria-live="polite">
        {w.away?.text ?? 'Takes part in the next battle'}
      </p>
      {w.missWhy && !w.sitsOut && <p className={detailCss.empty}>Reason: {w.missWhy}</p>}
      {w.follows && (
        <p className={detailCss.empty}>He follows the {w.follows}: he takes part only with him on the roster.</p>
      )}
      {set && (
        <div role="group" aria-label="Next battles" className={controlsCss.partRow}>
          <button
            type="button"
            className={controlsCss.btn}
            aria-pressed={mode === 'takes'}
            onClick={() => set({ miss: 0, sitsOut: false })}
          >
            Takes part
          </button>
          <button
            type="button"
            className={controlsCss.btn}
            aria-pressed={mode === 'count'}
            onClick={() => set({ miss: Math.max(1, w.missGames), sitsOut: false })}
          >
            {w.missGames > 0 && !w.sitsOut
              ? `Misses next ${w.missGames === 1 ? 'battle' : `${w.missGames} battles`}`
              : 'Misses next battle'}
          </button>
          <button
            type="button"
            className={controlsCss.btn}
            aria-pressed={mode === 'until'}
            onClick={() => set({ miss: 0, sitsOut: true })}
          >
            Until switched back
          </button>
          {mode === 'count' && (
            <span className={controlsCss.stepper}>
              <button
                type="button"
                aria-label="One battle less"
                onClick={() => set({ miss: w.missGames - 1, sitsOut: false })}
              >
                −
              </button>
              <b aria-live="polite" aria-atomic="true">
                {w.missGames}
              </b>
              <button
                type="button"
                aria-label="One battle more"
                onClick={() => set({ miss: w.missGames + 1, sitsOut: false })}
              >
                +
              </button>
            </span>
          )}
        </div>
      )}
    </Section>
  );
}

/** His mutations or blessings and what the Mark of Chaos gives him: what sets him apart from others of his kind. */
function Gifts({ w }: { w: WarriorView }) {
  return (
    <>
      {w.mutations.length > 0 && (
        <Section title={w.mutationsName}>
          <Facts items={w.mutations} />
        </Section>
      )}
      {w.mark.length > 0 && (
        <Section title="Mark of Chaos">
          <Facts items={w.mark} />
        </Section>
      )}
    </>
  );
}

/** The latest thing that happened to an effect; what happened before it is put away. */
function EffectHistory({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  const older = lines.slice(0, -1);
  return (
    <>
      <ul className={detailCss.fxHistory} aria-label={`${title}: what happened`}>
        <li>{lines[lines.length - 1]}</li>
      </ul>
      {older.length > 0 && (
        <details className={fxCss.more}>
          <summary className={ui.fold}>History ({older.length})</summary>
          <ul className={detailCss.fxHistory}>
            {older.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** What changed him that is not gear, an advance or an injury (Rob, 27.12.2026): a line each effect, its rule in the bubble of its name, and
    below them the standing advantages that are his (read only: they come and go in the steps after a battle) and the numbers his mutations and
    Mark changed. Without anything and without a way to add, it is not there. */
function Effects({ u, acts }: { u: WarriorView | HireView; acts?: UnitActs }) {
  const gifts = isWarrior(u) ? u.giftChanges : [];
  const advantages = isWarrior(u) ? u.advantages : [];
  if (!u.effects.length && !gifts.length && !advantages.length && !acts?.addEffect) return null;
  return (
    <Section title="Lasting effects">
      {u.effects.length > 0 && (
        <ul className={detailCss.lore} aria-label={`Lasting effects of ${u.name}`}>
          {u.effects.map((e) => (
            <SwipeRow
              key={e.id}
              name={e.title}
              gone={
                acts?.removeEffect
                  ? { label: e.ownEnd ? 'Ended' : 'Remove', run: () => acts.removeEffect!(e.id), safe: 'undo' }
                  : undefined
              }
              head={
                <div className={rowCss.effect}>
                  <span className={detailCss.loreHead}>
                    <b>
                      <TipWord label={e.title} tips={e.tips} />
                    </b>
                    {e.times > 1 && <span className={fxCss.times}>×{e.times}</span>}
                    {e.change && (
                      <span className={e.bad ? `${detailCss.fxChange} ${detailCss.fxBad}` : detailCss.fxChange}>
                        {e.change}
                      </span>
                    )}
                  </span>
                  {e.status && <p className={fxCss.status}>{e.status}</p>}
                  <EffectHistory title={e.title} lines={e.history} />
                  {acts && (
                    <div className={controlsCss.acts}>
                      {e.due && acts.rollEffect && (
                        <button
                          type="button"
                          className={`${controlsCss.btn} ${controlsCss.gold}`}
                          aria-label={e.again ? `Roll again for ${e.title}` : undefined}
                          onClick={() => acts.rollEffect!(e.due!)}
                        >
                          {e.again ? 'Roll again' : `Roll for ${e.title}`}
                        </button>
                      )}
                      {acts.removeEffect && (
                        <button
                          type="button"
                          className={controlsCss.btn}
                          aria-label={e.ownEnd ? `Ended: ${e.title} of ${u.name}` : `Remove ${e.title} from ${u.name}`}
                          onClick={() => acts.removeEffect!(e.id)}
                        >
                          {e.ownEnd ? 'Ended' : 'Remove'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              }
            />
          ))}
        </ul>
      )}
      {advantages.length > 0 && (
        <ul className={detailCss.lore} aria-label={`Standing advantages of ${u.name}`}>
          {advantages.map((a, i) => (
            <li key={i}>
              <span className={detailCss.loreHead}>
                <b>
                  <TipWord label={a.label} tips={[{ name: a.name, line: '', text: a.text }]} />
                </b>
              </span>
              {a.from && <p className={fxCss.status}>{a.from}</p>}
            </li>
          ))}
        </ul>
      )}
      {gifts.length > 0 && (
        <ul className={detailCss.lines} aria-label={`Changes from the gifts of ${u.name}`}>
          {gifts.map((g) => (
            <li key={g.label}>
              {g.label}: {g.change}
            </li>
          ))}
        </ul>
      )}
      {acts?.addEffect && (
        <div className={controlsCss.acts}>
          <button type="button" className={controlsCss.btn} onClick={acts.addEffect}>
            + Add effect
          </button>
        </div>
      )}
    </Section>
  );
}

/** `alone`: the only section shown (a phone's tab); where all are, the gifts stand once, with the skills. */
function Overview({ u, acts, alone }: { u: WarriorView | HireView; acts?: UnitActs; alone?: boolean }) {
  const w = isWarrior(u) ? u : null;
  const group = !!w && !w.hero;
  const chips = cardChips(u);
  const togo = u.xp?.next != null && !u.advanceDue ? ` · ${u.xp.next - u.xp.value} to go` : '';
  return (
    <>
      {chips.length > 0 && (
        <div className={detailCss.chips} aria-label="Status">
          {chips.map((c, i) => (
            <ChipView key={i} chip={c} />
          ))}
        </div>
      )}
      <Section title="Profile" side={group ? 'same for the whole group' : undefined}>
        <Stats cells={u.stats} save={u.save} max={u.max} />
      </Section>
      {w && alone && <Gifts w={w} />}
      {/* on the overview only what there is; the way to add one stands with the skills and injuries */}
      {alone && (u.effects.length > 0 || (w && w.advantages.length > 0)) && <Effects u={u} acts={acts} />}
      {u.xp ? (
        <Section title="Experience" side={`${xpNote(u.xp)}${togo}`}>
          <Steps xp={u.xp} />
          {acts && (
            // the counters are built alike and are as wide as the two columns of the buttons under them
            <div className={detailCss.counters}>
              <Stepper xp={u.xp} who={u.name} group={group} acts={acts} />
              {acts.battles && (
                <span className={controlsCss.stepper}>
                  <button
                    type="button"
                    aria-label={`One battle less for ${u.name}`}
                    disabled={u.battles <= 0}
                    onClick={() => acts.battles!(-1)}
                  >
                    −
                  </button>
                  <span className={controlsCss.stepValue}>
                    Battles fought{' '}
                    <b aria-live="polite" aria-atomic="true">
                      {u.battles}
                    </b>
                  </span>
                  <button type="button" aria-label={`One battle more for ${u.name}`} onClick={() => acts.battles!(1)}>
                    +
                  </button>
                </span>
              )}
            </div>
          )}
          {!acts && (
            <p className={detailCss.plain}>
              Exp <b>{u.xp.value}</b>
              {group ? ' (group)' : ''}
            </p>
          )}
          {u.battles > 0 && !acts?.battles && (
            <div className={detailCss.battlesLine}>
              <span>Battles fought</span>
              <b>{u.battles}</b>
            </div>
          )}
          {w && w.expNeeded != null && (
            <p className={detailCss.plain}>
              Needs <b>{w.expNeeded}</b> exp for the advances {group ? 'the group has' : 'he has'}.
            </p>
          )}
        </Section>
      ) : (
        <p className={detailCss.empty}>Gains no experience.</p>
      )}
      {acts && (
        <div className={controlsCss.acts}>
          {w?.takePlace && (
            <button type="button" className={`${controlsCss.btn} ${controlsCss.gold}`} onClick={acts.advance}>
              Take a fallen Hero's place
            </button>
          )}
          {u.xp && (
            <button
              type="button"
              className={`${controlsCss.btn} ${u.advanceDue ? controlsCss.gold : ''}`}
              onClick={acts.advance}
            >
              Advance
            </button>
          )}
          {w?.addMan && (
            <button type="button" className={controlsCss.btn} disabled={'why' in w.addMan} onClick={acts.addMan}>
              + Man{'cost' in w.addMan ? ` · ${w.addMan.cost} gc` : ''}
            </button>
          )}
          {w && w.captive != null ? (
            <button
              type="button"
              className={controlsCss.btn}
              aria-label={`Captivity of ${u.name}: how it ended`}
              onClick={acts.captive}
            >
              Captivity…
            </button>
          ) : (
            (w || u.xp) && (
              <button
                type="button"
                className={controlsCss.btn}
                aria-label={`Injury for ${u.name}`}
                onClick={acts.injury}
              >
                Injury
              </button>
            )
          )}
          {w?.canLead && acts.lead && (
            <button type="button" className={controlsCss.btn} onClick={acts.lead}>
              Lead the warband
            </button>
          )}
        </div>
      )}
      {acts && w?.addMan && 'why' in w.addMan && <p className={detailCss.why}>No more men: {w.addMan.why}.</p>}
      {w && group && (
        <Section title="Men" side={`${w.count} in the group`}>
          <ul className={detailCss.men} aria-label={`Men of ${u.name}`}>
            {w.men.map((m) => (
              <SwipeRow
                key={m.i}
                className={rowCss.man}
                name={m.name}
                // the last man of a group goes with his group, not alone
                gone={
                  acts?.dismissMan && w.count > 1
                    ? { label: `Dismiss ${m.name}`, run: () => acts.dismissMan!(m.i), safe: 'undo' }
                    : undefined
                }
                head={
                  acts?.man ? (
                    <button
                      type="button"
                      className={m.named ? undefined : detailCss.unnamed}
                      aria-label={`${m.name}: name or dismiss`}
                      onClick={() => acts.man!(m.i)}
                    >
                      {m.name}
                    </button>
                  ) : (
                    <span className={m.named ? undefined : detailCss.unnamed}>{m.name}</span>
                  )
                }
              />
            ))}
          </ul>
        </Section>
      )}
      {!w && !isWarrior(u) && u.equipment && (
        <Section title="Equipment">
          <p>{u.equipment}</p>
        </Section>
      )}
      {u.rules.length > 0 && (
        <Section title="Special rules">
          <Facts items={u.rules} chips />
        </Section>
      )}
      {w && (w.away || w.follows || acts?.participation) && <NextBattles w={w} acts={acts} />}
    </>
  );
}

function Gear({ w, acts }: { w: WarriorView; acts?: UnitActs }) {
  return (
    <Section title="Equipment" side={w.equipment.length ? `${w.equipment.length} carried` : undefined}>
      {w.equipment.length === 0 && <Facts items={[]} empty="Nothing carried yet." />}
      {/* by kind, as the items are (#113) */}
      {[...new Set(w.equipment.map((f) => f.group ?? ''))].map((g) => (
        <div key={g} className={detailCss.gearGroup}>
          {g && <h4>{g}</h4>}
          <Facts items={w.equipment.filter((f) => (f.group ?? '') === g)} />
        </div>
      ))}
      {acts && (
        <div className={controlsCss.acts}>
          {acts.equipSheet && (
            <button type="button" className={`${controlsCss.btn} ${controlsCss.primary}`} onClick={acts.equipSheet}>
              Equipment &amp; rare items
            </button>
          )}
          {acts.equipLink && (
            <Link to={acts.equipLink} className={`${controlsCss.btn} ${controlsCss.primary}`}>
              Equipment – at the Trading Post
            </Link>
          )}
        </div>
      )}
    </Section>
  );
}

function Skills({ u, acts }: { u: WarriorView | HireView; acts?: UnitActs }) {
  const w = isWarrior(u) ? u : null;
  const adv = acts?.taken?.advances ?? [];
  const mine = w ? w.injuries : [];
  return (
    <>
      <Section title="Skills">
        <Facts items={u.skills} empty={u.xp ? 'No skills yet. The next advance can bring one.' : 'None.'} />
      </Section>
      {u.spells.length > 0 && (
        <Section title="Spells">
          <Facts items={u.spells} />
        </Section>
      )}
      {u.lore && (
        <Section
          title={`Spell list · ${u.lore.name}`}
          side={u.lore.open > 0 && acts?.learnSpell ? `${u.lore.open} to choose at the start` : undefined}
        >
          <ul className={detailCss.lore} aria-label={`Spell list: ${u.lore.name}`}>
            {u.lore.spells.map((sp) => (
              <li
                key={sp.name}
                className={sp.known ? detailCss.loreKnown : undefined}
                data-known={sp.known || undefined}
              >
                <span className={detailCss.loreHead}>
                  <b>{sp.name}</b>
                  {sp.diff && (
                    <span className={detailCss.loreDiff} data-cast data-known={sp.known || undefined}>
                      cast on {sp.diff}
                      {sp.red > 0 && `(−${sp.red})`}
                      {sp.diff === 'auto' ? '' : '+'}
                    </span>
                  )}
                  {sp.known && <span className={detailCss.loreMark}>known</span>}
                </span>
                {sp.text && (
                  <small>
                    <RuleWords parts={sp.parts} />
                  </small>
                )}
                {!sp.known && u.lore!.open > 0 && acts?.learnSpell && (
                  <button
                    type="button"
                    className={controlsCss.btn}
                    onClick={() => acts.learnSpell!(sp.key)}
                  >{`Choose ${sp.name}`}</button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {w && <Gifts w={w} />}
      {acts && acts.chaos.length > 0 && (
        <div className={controlsCss.acts}>
          {acts.chaos.map((c) => (
            <span key={c.label} className={controlsCss.actWith}>
              <button type="button" className={controlsCss.btn} disabled={c.disabled} onClick={c.run}>
                {c.label}
              </button>
              {c.why && <small className={controlsCss.actWhy}>{c.why}</small>}
              {c.tips && c.tips.length > 0 && <TipWord label={c.tips[0]!.name} tips={c.tips} />}
            </span>
          ))}
        </div>
      )}
      {w && (
        <Section title="Injuries">
          <Facts items={mine} empty="No lasting injuries." />
          {w.retire && <p className={detailCss.plain}>Blind in both eyes: must retire</p>}
          {acts?.correctInjuries && (
            <div className={controlsCss.acts}>
              <button type="button" className={controlsCss.btn} onClick={acts.correctInjuries}>
                Injuries – correct
              </button>
            </div>
          )}
        </Section>
      )}
      <Effects u={u} acts={acts} />
      {acts && u.xp && (
        <Section title="Advances taken" side="correct a wrong entry">
          {adv.length > 0 ? (
            <ul className={detailCss.chipList}>
              {adv.map((a) => (
                <li key={a.stat} className={detailCss.plainChip}>
                  +{a.n} {a.stat}
                </li>
              ))}
            </ul>
          ) : (
            <p className={detailCss.empty}>No stat advances taken.</p>
          )}
          {acts.correctTaken && (
            <div className={controlsCss.acts}>
              <button type="button" className={controlsCss.btn} onClick={acts.correctTaken}>
                Advances taken – correct
              </button>
            </div>
          )}
        </Section>
      )}
    </>
  );
}

function Story({ u, acts }: { u: WarriorView | HireView; acts?: UnitActs }) {
  const w = isWarrior(u) ? u : null;
  if (!acts) return null;
  return (
    <>
      <Section title="Story and table">
        <Link to={acts.story} className={controlsCss.rowLink}>
          <span>
            {w && !w.hero ? 'Story so far' : 'Story so far & profile'}
            <small>Write his part of the chronicle</small>
          </span>
          <ArrowIcon />
        </Link>
        <Link to={acts.card} className={controlsCss.rowLink}>
          <span>
            Tabletop Simulator card<small>Name and description for the model</small>
          </span>
          <ArrowIcon />
        </Link>
      </Section>
      <Section title="Leaving the warband">
        <div className={controlsCss.acts}>
          {acts.outOfAction && (
            <button type="button" className={`${controlsCss.btn} ${controlsCss.danger}`} onClick={acts.outOfAction}>
              Out of action for good…
            </button>
          )}
          <button type="button" className={`${controlsCss.btn} ${controlsCss.danger}`} onClick={acts.leave.run}>
            {acts.leave.label}
          </button>
        </div>
      </Section>
    </>
  );
}

/** One section of the detail by its tab. */
function Part({ id, u, acts, alone }: { id: TabId; u: WarriorView | HireView; acts?: UnitActs; alone?: boolean }) {
  if (id === 'overview') return <Overview u={u} acts={acts} alone={alone} />;
  if (id === 'gear') return isWarrior(u) ? <Gear w={u} acts={acts} /> : null;
  if (id === 'skills') return <Skills u={u} acts={acts} />;
  return <Story u={u} acts={acts} />;
}

/** `tab`: the one section group shown (a phone); without it all of them (the pane, the printout). */
export function Detail({
  u,
  acts,
  tab,
  headed,
  id,
}: {
  u: WarriorView | HireView;
  acts?: UnitActs;
  tab?: TabId;
  headed?: boolean;
  id?: string;
}) {
  const shown = tab ? [tab] : tabsFor(u);
  const kind = isWarrior(u) ? (u.hero ? u.type : `Henchman group`) : `${u.kind}`;
  return (
    <article className={detailCss.detail} aria-label={u.name} id={id}>
      {headed && (
        <header className={detailCss.unitHead}>
          <h2>
            {u.name}
            {isWarrior(u) && !u.hero && <span className={rowCss.count}> ×{u.count}</span>}
          </h2>
          {acts && (
            <button type="button" className={ui.iconButton} aria-label={`Rename ${u.name}`} onClick={acts.editName}>
              <IconEdit />
            </button>
          )}
          <span>{u.name !== u.type ? u.type : kind}</span>
        </header>
      )}
      {shown.map((t) => (
        <Part key={t} id={t} u={u} acts={acts} alone={!!tab} />
      ))}
    </article>
  );
}
