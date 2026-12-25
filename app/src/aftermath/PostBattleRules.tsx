/* The post-battle sequence as one overview (N1): the ten steps in the rulebook's order, each with the tables it needs, read from the
   rules data. For reading at the table, with or without a campaign. */
import * as core from '@mordheim/core';
import type { GameData } from '@mordheim/core';
import { useMemo } from 'react';
import { RULES } from '../app/paths.ts';
import { useGameData } from '../game/useGameData.ts';
import { LinkedAbove } from '../ui/linkedAbove.ts';
import { RulesTable } from '../ui/RulesTable.tsx';
import ui from '../ui/ui.module.css';
import styles from './PostBattleRules.module.css';
import {
  experienceTables,
  injuryTables,
  locationGroups,
  sequenceTable,
  shardsTable,
  wyrdPriceTable,
} from './tables.ts';
import { BackLink } from '../ui/BackLink.tsx';

function Step({
  n,
  title,
  link,
  text,
  children,
}: {
  n: number;
  title: string;
  link: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={`${ui.card} ${ui.stack} ${styles.step}`} aria-labelledby={`pb-step-${n}`}>
      <h2 id={`pb-step-${n}`}>
        {n}. {title}
      </h2>
      <p>{text}</p>
      <LinkedAbove value={link}>{children}</LinkedAbove>
      <div className={ui.row}>
        <a href={link} target="_blank" rel="noopener noreferrer" className={ui.buttonQuiet}>
          Rules ↗
        </a>
      </div>
    </section>
  );
}

/* a table with more rows than this is folded until asked for (#270) */
const LONG = 5;

function Table({ t }: { t: ReturnType<typeof shardsTable> }) {
  return <RulesTable caption={t.title} head={t.head} rows={t.rows} note={t.note} link={t.link} rowHeads={false} />;
}

/** A table of the overview, folded when it is long. */
function T({ t }: { t: ReturnType<typeof shardsTable> }) {
  if (t.rows.length <= LONG) return <Table t={t} />;
  return (
    <details>
      <summary className={ui.fold}>{t.title}</summary>
      <Table t={t} />
    </details>
  );
}

function Overview({ data }: { data: GameData }) {
  const inj = injuryTables(data),
    xp = experienceTables(data),
    seq = sequenceTable(data),
    places = locationGroups(data);
  const text = Object.fromEntries(data.PB_SEQUENCE);
  const step = (key: string) => {
    const i = core.PB_ORDER.indexOf(key);
    const s = core.PB_STEPS[i]!;
    return { n: i + 1, title: s[1], link: s[2], text: text[key] ?? '' };
  };
  return (
    <>
      <T t={seq} />
      <Step {...step('injuries')}>
        <T t={inj.hero} />
        <T t={inj.hench} />
      </Step>
      <Step {...step('experience')}>
        <T t={xp.awards} />
        <T t={xp.underdog} />
        <T t={xp.hero} />
        <T t={xp.hench} />
      </Step>
      <Step {...step('exploration')}>
        <T t={shardsTable(data)} />
        {places.map((g) => (
          <details key={g.id}>
            <summary className={ui.fold}>{g.title}</summary>
            <Table t={g.table} />
          </details>
        ))}
      </Step>
      <Step {...step('wyrdstone')}>
        <T t={wyrdPriceTable()} />
      </Step>
      {['veterans', 'rare', 'dramatis', 'recruits', 'equipment', 'rating'].map((k) => (
        <Step key={k} {...step(k)} />
      ))}
    </>
  );
}

export function PostBattleRules() {
  const data = useGameData();
  const body = useMemo(() => <Overview data={data} />, [data]);
  return (
    <section className={`${ui.page} ${ui.measure} ${styles.page}`}>
      <div>
        <BackLink to={RULES}>Rules</BackLink>
        <h1>After the battle</h1>
        <p className={ui.muted}>The ten steps and their tables, in the order of the rulebook. {data.PB_SOURCE}</p>
      </div>
      {body}
    </section>
  );
}
