/* "Suggested battles" at the head of the Battles tab (R12): from three warbands on, and while no battle of the next number is set
   up, up to three ways to pair them for it – by who has met whom, the ratings and where the map lets each pair fight (core
   pairings.ts). Every member reads them; a leader opens "New battle" from a pair. Nothing is set up by itself. */
import { suggestPairings, type GameData, type Pairing, type PairingSuggestion } from '@mordheim/core';
import { Suspense } from 'react';
import { Link } from 'react-router';
import { Crest } from '../../art/Crest.tsx';
import { useGameData } from '../../game/useGameData.ts';
import ui from '../../ui/ui.module.css';
import type { CampaignView } from '../api.ts';
import chips from '../Campaign.module.css';
import { MAP_READY } from '../map/ready.ts';
import { useNewBattle, type NewBattlePreset } from '../NewBattle.tsx';
import styles from './Battles.module.css';
import { nextNumber } from './numbers.ts';

/** From this many warbands on, somebody has to choose who fights whom. */
const FROM_WARBANDS = 3;
const PLACES = 3;
const CHOICES = ['First choice', 'Second', 'Third'];
const WORDS = ['', '', '', 'three', 'four', 'five', 'six', 'seven', 'eight'];

interface Props {
  id: string;
  view: CampaignView;
  lead: boolean;
}

function met(p: Pairing): string {
  if (p.duels) return `fought ${p.duels === 1 ? 'once' : p.duels === 2 ? 'twice' : `${p.duels} times`} one on one`;
  if (p.larger.length === 1) return `met only in the ${WORDS[p.larger[0]!] ?? p.larger[0]}-way battle`;
  return p.larger.length ? 'met only in larger battles' : 'have not met';
}

interface CardProps extends Props {
  data: GameData;
  pair: Pairing;
  onSetUp: (preset: NewBattlePreset) => void;
}

function PairCard({ id, view, lead, data, pair, onSetUp }: CardProps) {
  const of = (warbandId: string) => view.enrolments.find((e) => e.warbandId === warbandId)!;
  const name = (warbandId: string) => of(warbandId).name || of(warbandId).wbName;
  const who = (warbandId: string) => (
    <span className={styles.who}>
      <Crest wb={of(warbandId).wbType} subtype={of(warbandId).subtype} size={24} />
      {name(warbandId)}
    </span>
  );
  const places = pair.places.slice(0, PLACES);
  const [x, y] = pair.ratings;
  const reasons = [
    met(pair),
    `rating ${x ?? '–'} : ${y ?? '–'}`,
    pair.underdog ? `underdog +${pair.underdog.bonus} for ${name(pair.underdog.warbandId)}` : 'no underdog bonus',
  ];
  return (
    <article className={styles.pair}>
      <h4>
        {who(pair.a)} <span className={ui.muted}>vs</span> {who(pair.b)}
      </h4>
      <ul className={styles.reasons}>
        {reasons.map((r) => (
          <li key={r} className={`${chips.chip} ${styles.reason}`}>
            {r}
          </li>
        ))}
      </ul>
      {places.length > 0 && (
        <div className={ui.row}>
          <span className={ui.muted}>Where:</span>
          {places.map((d) => {
            const place = data.DISTRICTS.find((x) => x.id === d)!.name;
            return MAP_READY ? (
              <Link
                key={d}
                className={ui.buttonQuiet}
                to={`/campaign/${id}/map?district=${d}&pair=${pair.a},${pair.b}`}
              >
                {place}
              </Link>
            ) : (
              <span key={d}>{place}</span>
            );
          })}
        </div>
      )}
      {lead && (
        <div className={ui.row}>
          <button
            type="button"
            className={ui.buttonQuiet}
            onClick={() => onSetUp({ district: places[0] ?? '', warbandIds: [pair.a, pair.b] })}
          >
            New battle…
          </button>
        </div>
      )}
    </article>
  );
}

function Choice({ title, choice, ...card }: Omit<CardProps, 'pair'> & { title: string; choice: PairingSuggestion }) {
  const name = (warbandId: string) => {
    const e = card.view.enrolments.find((x) => x.warbandId === warbandId)!;
    return e.name || e.wbName;
  };
  const headId = `b-choice-${title.split(' ')[0]!.toLowerCase()}`;
  return (
    <div className={styles.choice} role="group" aria-labelledby={headId}>
      <h3 id={headId}>{title}</h3>
      {choice.pairs.map((p) => (
        <PairCard key={`${p.a} ${p.b}`} {...card} pair={p} />
      ))}
      {choice.bye !== null && (
        <p className={ui.muted}>
          {name(choice.bye)} sits out.
          {choice.three &&
            ` Or a battle of three: ${name(choice.three[0])}, ${name(choice.three[1])} and ${name(choice.three[2])}.`}
        </p>
      )}
    </div>
  );
}

function Section({ id, view, lead }: Props) {
  const data = useGameData();
  const sheet = useNewBattle(id, view);
  const n = nextNumber(view);
  const active = view.enrolments.filter((e) => e.status === 'active');
  const map = view.map;
  const choices = suggestPairings(data, {
    warbands: active.map((e) => ({ id: e.warbandId, rating: e.tag?.totals.rating ?? null, since: e.fromRound ?? 0 })),
    battles: (view.battles ?? []).flatMap((b) =>
      b.status === 'closed' && b.warbandIds ? [{ round: b.round, warbandIds: b.warbandIds }] : [],
    ),
    ...(map ? { map: { battles: map.battles, holders: map.holders, mapReach: map.mapReach } } : {}),
  });
  const where = !map ? '' : map.mapReach ? ' and where each pair can reach' : ' and every district (reach rule off)';
  return (
    <section className={`${ui.section} ${styles.suggested}`} aria-labelledby="b-suggested">
      <h2 id="b-suggested">Suggested battles</h2>
      <p className={ui.muted}>
        For battle {n}, from who has met whom, the ratings{where}.
      </p>
      <div className={styles.choices}>
        {choices.map((c, i) => (
          <Choice
            key={CHOICES[i]}
            title={CHOICES[i]!}
            choice={c}
            id={id}
            view={view}
            lead={lead}
            data={data}
            onSetUp={sheet.open}
          />
        ))}
      </div>
      <p className={ui.noteLine}>A suggestion only: the leaders set the battle up.</p>
      {lead && sheet.element}
    </section>
  );
}

export function Suggested(props: Props) {
  const { view } = props;
  const n = nextNumber(view);
  const enough = view.enrolments.filter((e) => e.status === 'active').length >= FROM_WARBANDS;
  if (!enough || (view.battles ?? []).some((b) => b.round === n)) return null;
  return (
    <Suspense fallback={null}>
      <Section {...props} />
    </Suspense>
  );
}
