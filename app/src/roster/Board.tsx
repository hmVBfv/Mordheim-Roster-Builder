/* The warriors of one warband, as the roster mockup draws them (docs/ui.md
   §3, docs/mockups/roster-v2.html): a compact row each – name, the whole
   profile, experience, what sets him apart, what he carries. A phone opens
   the warrior under his row, with tabs; from the width of a desktop he stays
   in a pane beside the list, every section open. The same board shows
   another player's warband, read-only (without `acts`). */
import { ArrowIcon, IconEdit } from '../ui/icons.tsx';
import { RuleWords } from '../ui/RuleWords.tsx';
import { SwipeHint } from '../ui/swipe/SwipeHint.tsx';
import { SwipeRow } from '../ui/swipe/SwipeRow.tsx';
import ui from '../ui/ui.module.css';
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Detail, TAB_LABEL, tabsFor, type TabId, type UnitActs } from './Detail.tsx';
import { PrintSheet } from './Print.tsx';
import { ChipView, Strip, XpBar, XpLabel, xpWords } from './Bits.tsx';
import { useLayout, type Layout } from './useLayout.ts';
import { unitRow, type HireView, type RosterView, type UnitRow, type WarriorView } from './view.ts';
import boardCss from './Board.module.css';
import bitsCss from './Bits.module.css';
import rowCss from './Row.module.css';
import detailCss from './Detail.module.css';
import rulesCss from './WarbandRules.module.css';

type Unit = WarriorView | HireView;

/* What a screen reader hears of a row besides his name: experience, the whole profile, what sets him apart, what he carries. */
const rowWords = (r: UnitRow): string =>
  [
    r.xp && `${xpWords(r.xp)}${r.ready ? ', an advance is ready' : ''}`,
    r.stats
      .map((c) => `${c.key} ${c.value}`)
      .concat(r.save != null ? [`Sv ${r.save}`] : [])
      .join(', '),
    [...r.chips.map((c) => c.label), ...(r.chipsMore ? [`${r.chipsMore} more`] : [])].join(', '),
    r.equipment && `Carries ${r.equipment}`,
    r.special && `Special rules: ${r.special.replaceAll(' · ', ', ')}`,
  ]
    .filter(Boolean)
    .join('. ');

/* A phone may fold the list to name, experience and what sets each warrior apart; kept on the device like the theme. */
const COMPACT_KEY = 'roster-compact';
const readCompact = (): boolean => {
  try {
    return localStorage.getItem(COMPACT_KEY) === '1';
  } catch {
    return false;
  }
};

/** "1 man", "2 men". */
const men = (n: number) => `${n} ${n === 1 ? 'man' : 'men'}`;

/** How long a new recruit's row stays marked. */
const NEW_MS = 2500;

function RowView({
  r,
  layout,
  current,
  fresh,
  onSeen,
  onPick,
  rename,
  quick,
  children,
}: {
  r: UnitRow;
  layout: Layout;
  current: boolean;
  /** Just recruited: brought into view and marked. */ fresh: boolean;
  onSeen: () => void;
  onPick: () => void;
  rename?: () => void;
  quick?: UnitActs['quick'];
  children?: ReactNode;
}) {
  const stack = layout === 'stack';
  const li = useRef<HTMLElement>(null);
  const words = useId();
  const label = [r.name, r.count != null ? men(r.count) : null, r.sub].filter(Boolean).join(', ');
  // the row one taps stays where the finger is (report of 9.11.2026): where it moves – the row that was open above it closes – the page follows by as much
  const tapped = useRef<number | null>(null);
  useLayoutEffect(() => {
    const before = tapped.current;
    tapped.current = null;
    if (!stack || !current || before == null || !li.current) return;
    const moved = li.current.getBoundingClientRect().top - before;
    if (Math.abs(moved) > 1) window.scrollBy(0, moved);
  }, [stack, current]);
  // a new recruit stands where his unit does, often far down the list: the page goes to him (finding B3)
  const seen = useEffectEvent(onSeen);
  const wasStack = useEffectEvent(() => stack);
  useEffect(() => {
    if (!fresh) return undefined;
    li.current?.scrollIntoView?.({ block: wasStack() ? 'start' : 'nearest' });
    const t = setTimeout(() => seen(), NEW_MS);
    return () => clearTimeout(t);
  }, [fresh]);
  return (
    <SwipeRow
      ref={li}
      className={rowCss.row}
      data-new={fresh || undefined}
      data-kind={r.kind}
      data-open={stack && current}
      data-away={r.away || undefined}
      aria-current={!stack && current ? 'true' : undefined}
      name={r.name}
      {...quick}
      head={
        <>
          <button
            type="button"
            className={rowCss.rowBtn}
            aria-label={label}
            aria-describedby={words}
            aria-expanded={stack ? current : undefined}
            aria-pressed={stack ? undefined : current}
            onClick={() => {
              tapped.current = li.current?.getBoundingClientRect().top ?? null;
              onPick();
            }}
          >
            <span className={rowCss.r1}>
              <span className={rowCss.who}>
                <span className={rowCss.nm}>
                  {r.name}
                  {r.count != null && <span className={rowCss.count}> ×{r.count}</span>}
                </span>
                {r.sub && <span className={rowCss.ty}>{r.sub}</span>}
              </span>
              {r.xp && (
                <span className={`${bitsCss.xpc} ${r.ready ? bitsCss.ready : ''}`}>
                  <XpLabel xp={r.xp} ready={r.ready} />
                  <XpBar xp={r.xp} />
                </span>
              )}
            </span>
            <Strip cells={r.stats} save={r.save} />
            <span className={rowCss.r3}>
              {r.chips.map((c, i) => (
                <ChipView key={i} chip={c} />
              ))}
              {r.chipsMore > 0 && (
                <span className={bitsCss.chip} title="More on the card">
                  +{r.chipsMore}
                </span>
              )}
              <span className={rowCss.tail}>
                <span className={rowCss.gear}>{r.carries || 'No equipment'}</span>
                <ArrowIcon to="down" className={rowCss.chev} />
              </span>
            </span>
          </button>
          <span id={words} className="visually-hidden">
            {rowWords(r)}
          </span>
          {stack && current && rename && (
            <button
              type="button"
              className={`${ui.iconButton} ${rowCss.rowPencil}`}
              aria-label={`Rename ${r.name}`}
              onClick={rename}
            >
              <IconEdit />
            </button>
          )}
        </>
      }
    >
      {children}
    </SwipeRow>
  );
}

/* The four sections of a phone, as tabs; ← and → move between them. */
function Tabs({ ids, tab, onTab }: { ids: TabId[]; tab: TabId; onTab: (t: TabId) => void }) {
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = ids[(ids.indexOf(tab) + step + ids.length) % ids.length]!;
    onTab(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };
  return (
    <div role="tablist" aria-label="Sections" className={detailCss.tabs} onKeyDown={key}>
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          data-tab={id}
          aria-selected={tab === id}
          tabIndex={tab === id ? 0 : -1}
          onClick={() => onTab(id)}
        >
          {TAB_LABEL[id]}
        </button>
      ))}
    </div>
  );
}

export interface BoardProps {
  v: RosterView;
  /** What each warrior may do; without it the board only reads. */
  acts?: (u: Unit) => UnitActs;
  /** Under the list: the fallen, the hint of an empty warband. */
  after?: ReactNode;
  /** The warband's own functions: below the list, or the third column. */
  panel?: ReactNode;
  /** The browser is printing: the sheet replaces the list. */
  printing?: boolean;
  /** A warrior just recruited, to be opened and shown; a new `n` for each. */
  reveal?: { key: string; n: number } | null;
  /** No battle fought yet: a warrior is opened to equip him, so on a phone his card starts on the gear. */
  founding?: boolean;
}

export function Board({ v, acts, after, panel, printing, reveal, founding }: BoardProps) {
  const [layout, ref] = useLayout();
  const stack = layout === 'stack';
  const [picked, setPicked] = useState<string | null>(null);
  // the tab the player chose; a card just opened starts with the usual one
  const [chosen, setTab] = useState<TabId | null>(null);
  const tab: TabId = chosen ?? (founding ? 'gear' : 'overview');
  const [compact, setCompact] = useState(readCompact);
  const [revealed, setRevealed] = useState(0);
  const [fresh, setFresh] = useState<string | null>(null);
  if (reveal && reveal.n !== revealed) {
    setRevealed(reveal.n);
    setPicked(reveal.key);
    setTab(null);
    setFresh(reveal.key);
  }
  const toggleCompact = () => {
    const next = !compact;
    setCompact(next);
    try {
      localStorage.setItem(COMPACT_KEY, next ? '1' : '0');
    } catch {
      /* keeps it for this visit */
    }
  };
  const groups = [
    { id: 'heroes', title: 'Heroes', note: `${v.heroCount} of ${v.heroMax}`, units: v.heroes as Unit[] },
    {
      id: 'henchmen',
      title: 'Henchmen',
      note: men(v.henchmen.reduce((n, w) => n + w.count, 0)),
      units: v.henchmen as Unit[],
    },
    { id: 'hires', title: 'Hired Swords & Dramatis Personae', note: '', units: v.hires as Unit[] },
  ].filter((g) => g.units.length);
  const all = groups.flatMap((g) => g.units);
  // a phone opens nothing until asked; a desktop always shows someone
  const current = all.find((u) => u.key === picked) ?? (stack ? null : (all[0] ?? null));
  const pick = (u: Unit) => {
    if (stack) {
      setPicked(current?.key === u.key ? null : u.key);
      setTab(null);
    } else setPicked(u.key);
  };
  const shownTab = (u: Unit): TabId => (tabsFor(u).includes(tab) ? tab : 'overview');

  return (
    <div ref={ref} className={boardCss.board} data-layout={layout} data-compact={stack && compact ? 'true' : undefined}>
      {printing && <PrintSheet v={v} />}
      <div className={`${boardCss.list} ${boardCss.screenOnly}`}>
        <div className={boardCss.listTools}>
          {v.unitChoice && (
            <details className={rulesCss.wbSpells} aria-label="Unit choice">
              <summary className={ui.fold}>Unit choice</summary>
              {v.unitChoice.rows ? (
                <>
                  {(
                    [
                      ['hero', 'Heroes'],
                      ['hench', 'Henchmen'],
                    ] as const
                  ).map(([kind, title]) => {
                    const rows = v.unitChoice!.rows!.filter((r) => (r.kind ?? 'hench') === kind);
                    return (
                      rows.length > 0 && (
                        <div key={kind}>
                          <h3 className={rulesCss.wbChoiceHead}>{title}</h3>
                          <ul className={rulesCss.wbChoiceList}>
                            {rows.map((r) => (
                              <li key={r.name}>
                                <span>
                                  {r.name}
                                  {r.note && <small> · {r.note}</small>}
                                </span>
                                <b>{r.limit}</b>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )
                    );
                  })}
                </>
              ) : (
                <p className={rulesCss.wbChoice}>{v.unitChoice.text}</p>
              )}
            </details>
          )}
          {v.warbandRules.length > 0 && (
            <details className={rulesCss.wbSpells} aria-label="Warband rules">
              <summary className={ui.fold}>Warband rules</summary>
              <p className={rulesCss.wbSpellNote}>For the whole warband.</p>
              <dl className={rulesCss.wbRuleList}>
                {v.warbandRules.map((r) => (
                  <div key={r.name}>
                    <dt>{r.name}</dt>
                    <dd>{r.text}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          {v.spells.length > 0 && (
            <details className={rulesCss.wbSpells} aria-label="Spells and prayers">
              <summary className={ui.fold}>Spells and prayers</summary>
              {v.spells.map((src) => (
                <div key={src.label ?? 'warband'} className={rulesCss.wbSpellSource}>
                  {src.label && <h3 className={rulesCss.wbChoiceHead}>{src.label}</h3>}
                  {src.schools.map((sch) => (
                    <section key={sch.key} aria-label={sch.name}>
                      <h4 className={rulesCss.wbSchool}>{sch.name}</h4>
                      {sch.note && <p className={rulesCss.wbSpellNote}>{sch.note}</p>}
                      <ul className={rulesCss.wbSpellList}>
                        {sch.spells.map((sp) =>
                          sp.heading ? (
                            <li key={sp.name} className={rulesCss.wbSpellHeading}>
                              {sp.name}
                            </li>
                          ) : (
                            <li key={sp.name}>
                              <b>{sp.name}</b>
                              {sp.difficulty && <small>Difficulty {sp.difficulty}</small>}
                              {sp.lore && <em className={rulesCss.wbSpellLore}>{sp.lore}</em>}
                              <span>
                                <RuleWords parts={sp.parts} />
                              </span>
                            </li>
                          ),
                        )}
                      </ul>
                    </section>
                  ))}
                </div>
              ))}
            </details>
          )}
          {stack && all.length > 3 && (
            <button type="button" className={`${ui.buttonQuiet} ${boardCss.compactToggle}`} onClick={toggleCompact}>
              {compact ? 'Show full profiles' : 'Compact list'}
            </button>
          )}
        </div>
        {/* only where there is something to swipe: another player's warband is read */}
        {acts && all.length > 0 && <SwipeHint />}
        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`board-${g.id}`}>
            <div className={boardCss.groupHead}>
              <h2 id={`board-${g.id}`}>{g.title}</h2>
              {g.note && <span>{g.note}</span>}
            </div>
            <ul className={boardCss.rows}>
              {g.units.map((u) => {
                const open = current?.key === u.key;
                return (
                  <RowView
                    key={u.key}
                    r={unitRow(u, stack && open)}
                    layout={layout}
                    current={open}
                    fresh={fresh === u.key}
                    onSeen={() => setFresh(null)}
                    onPick={() => pick(u)}
                    rename={acts?.(u).editName}
                    quick={acts?.(u).quick}
                  >
                    {stack && open && (
                      <div className={detailCss.open}>
                        <Tabs ids={tabsFor(u)} tab={shownTab(u)} onTab={setTab} />
                        <div role="tabpanel" aria-label={TAB_LABEL[shownTab(u)]}>
                          <Detail u={u} acts={acts?.(u)} tab={shownTab(u)} />
                        </div>
                      </div>
                    )}
                  </RowView>
                );
              })}
            </ul>
          </section>
        ))}
        {after}
      </div>
      {!stack && current && (
        <aside className={`${boardCss.pane} ${boardCss.screenOnly}`} aria-label="Selected warrior">
          <Detail u={current} acts={acts?.(current)} headed />
        </aside>
      )}
      {panel && <div className={`${boardCss.side} ${boardCss.screenOnly}`}>{panel}</div>}
    </div>
  );
}
