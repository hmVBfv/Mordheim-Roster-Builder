/* The AI pack sheet (phase 4b4a; concept.md 4.10, docs/mockups/timeline.html):
   the material for whoever writes the chronicle, as one Markdown prompt a
   leader gives Claude in a chat – of one battle in the order of the timeline,
   for the prologue, or the whole campaign so far. The app calls no AI. Leaders
   only, because hidden background goes in, each piece with the rule how far it
   may be told. The leader chooses what it is for, the parts and the language
   and sees the prompt as it will be copied; the same choice is there as data
   (.json) for tools. */
import {
  buildPack,
  buildPackJson,
  LONG_PACK,
  PACK_PARTS,
  packSize,
  PARTS_OF,
  type PackKind,
  type PackLang,
  type PackOptions,
  type PackPart,
} from '@mordheim/core';
import { useEffect, useId, useMemo, useState } from 'react';
import { errorText } from '../account/api.ts';
import { battleTitle, type BattleSummary } from '../battle/api.ts';
import type { CampaignView } from '../campaign/api.ts';
import { useGameData } from '../game/useGameData.ts';
import choiceCss from '../ui/Choice.module.css';
import type { Segment } from '../timeline/build.ts';
import { copyText, fileSlug, saveFile } from '../ui/files.ts';
import ui from '../ui/ui.module.css';
import type { Gathered } from './common.ts';
import { gatherPack } from './gather.ts';
import { gatherCampaign, gatherPrologue } from './gatherCampaign.ts';
import styles from './Pack.module.css';

const KINDS: [PackKind, string, string][] = [
  ['battle', 'A battle', 'for its chapter: who fought, what happened, what came of it'],
  ['prologue', 'The prologue', 'who came to Mordheim, and what was written of them before the first battle'],
  ['campaign', 'The campaign so far', 'for a new chat: every battle, every warband and its warriors’ lives'],
];
/** What is always in. */
const ALWAYS: Record<PackKind, [string, string]> = {
  battle: [
    'The battle in story order',
    'who fought, with every warrior and what he carries, the scenario, what the records say at a glance, what was recorded of the battle, as arranged on the Timeline, and what became of each casualty',
  ],
  prologue: [
    'The warbands as they began',
    'each warband’s warriors when it joined the campaign, its own prologue and what its player wrote of them',
  ],
  campaign: [
    'Where everything stands',
    'each warband in numbers, every battle with what the records say at a glance, the warriors of today and how the fallen fell',
  ],
};
type Labels = Partial<Record<PackPart, [string, string]>>;
const PARTS: Record<PackPart, [string, string]> = {
  aftermath: [
    'Aftermath and advances',
    'deaths, injuries, advances, equipment and gold per warband, each with the player’s explanation and what the warrior did in this battle',
  ],
  lives: ['Lives', 'what each warrior has lived through, battle by battle, with the notes that name him'],
  canon: ['Canon', 'names, titles and voices in German and English, from the warriors’ profiles'],
  world: ['World', 'the districts held, factions, people and the standing of each warband'],
  notes: ['Notes of the round', 'the public notes of the interlude; sealed ones once opened'],
  plan: [
    'The leaders’ plan ⚑',
    'the red thread written for this battle under Background → Plans, as direction for the writer',
  ],
  background: [
    'Background ⚑',
    'threads, people and places that have started, each with how far it may be told as a hard rule',
  ],
  story: ['The story so far', 'the backstory before the app, the chapters written so far and the last one in full'],
  style: ['Style', 'the campaign’s style guide'],
};
/** Where a part holds something else than in a battle's pack. */
const OTHERWISE: Record<PackKind, Labels> = {
  battle: {},
  prologue: {
    story: ['The story so far', 'the backstory before the app and the prologue chapters there are, in full'],
  },
  campaign: {
    notes: ['Open threads', 'the public notes of that kind and what the players want next, newest first'],
    story: ['The chapters', 'a list of the published ones and the drafts'],
  },
};
/** What to do about a long one. */
const SHORTER: Record<PackKind, string> = {
  battle: 'Long: leave out parts the chapter does not need.',
  prologue: 'Long: leave out parts, or pick fewer warbands.',
  campaign: 'Long: leave out “Lives” or pick fewer warbands.',
};
const LANGS: [PackLang, string][] = [
  ['de', 'Deutsch'],
  ['en', 'English'],
  ['both', 'Both'],
];

const without = <T,>(set: ReadonlySet<T>, x: T): Set<T> => {
  const n = new Set(set);
  if (!n.delete(x)) n.add(x);
  return n;
};

/** The inside of the sheet: made anew each time it opens, so it asks the server again. */
export function PackForm({
  cid,
  campaign,
  view,
  segs,
  close,
  titleId,
}: {
  cid: string;
  campaign: string;
  view: CampaignView;
  segs: Segment[];
  close: () => void;
  titleId: string;
}) {
  const data = useGameData();
  const ids = useId();
  // the prompt is made from what the Timeline showed when the sheet opened; the Timeline asks the server again every 15 seconds, the prompt does not move under the leader's hands
  const [snap] = useState({ view, segs });
  const battles: BattleSummary[] = useMemo(
    () => [...(snap.view.battles ?? [])].sort((a, b) => b.round - a.round || b.createdAt.localeCompare(a.createdAt)),
    [snap],
  );
  const [kind, setKind] = useState<PackKind>(battles.length ? 'battle' : 'prologue');
  const [battleId, setBattleId] = useState(battles[0]?.id ?? '');
  const [parts, setParts] = useState<Set<PackPart>>(() => new Set(PACK_PARTS));
  /** The warbands left out. */
  const [leftOut, setLeftOut] = useState<Set<string>>(() => new Set());
  const [lang, setLang] = useState<PackLang>('de');
  /** What was gathered, by what it is for: the campaign is read once while the sheet is open. */
  const [got, setGot] = useState<Record<string, { g: Gathered } | { error: string }>>({});
  const [progress, setProgress] = useState<{ for: string; text: string } | null>(null);
  const [status, setStatus] = useState('');
  const key = kind === 'battle' ? `battle:${battleId}` : kind;
  const asked = key in got;

  useEffect(() => {
    if (asked) return;
    const battle = battles.find((b) => b.id === battleId);
    if (kind === 'battle' && !battle) return;
    let live = true;
    const args = { cid, campaign, view: snap.view, segs: snap.segs, data };
    const tell = (text: string) => {
      if (live) setProgress({ for: key, text });
    };
    const work =
      kind === 'battle'
        ? gatherPack({ ...args, battle: battle! })
        : kind === 'prologue'
          ? gatherPrologue(args, tell)
          : gatherCampaign(args, tell);
    work
      .then((g) => {
        if (live) setGot((cur) => ({ ...cur, [key]: { g } }));
      })
      .catch((e: unknown) => {
        if (live) setGot((cur) => ({ ...cur, [key]: { error: errorText(e) } }));
      });
    return () => {
      live = false;
    };
  }, [cid, campaign, snap, battles, battleId, kind, key, asked, data]);

  const here = got[key];
  const g = here && 'g' in here ? here.g : null;
  const error = here && 'error' in here ? here.error : null;
  const battle = battles.find((b) => b.id === battleId);
  const pack = useMemo(() => {
    if (!g) return null;
    const options: PackOptions = {
      parts: PARTS_OF[kind].filter((p) => parts.has(p)),
      lang,
      warbands: g.warbands.map((w) => w.id).filter((id) => !leftOut.has(id)),
    };
    const input = g.input(lang);
    return { input, options, text: buildPack(data, input, options) };
  }, [data, g, kind, lang, parts, leftOut]);
  const text = pack?.text ?? '';
  const size = packSize(text);
  const choose = (change: () => void) => {
    setStatus('');
    change();
  };

  const copy = () => {
    void copyText(text).then((ok) =>
      setStatus(
        ok
          ? 'Prompt copied. Paste it into a chat with Claude.'
          : 'Copying is not possible here. Select the text and copy it yourself.',
      ),
    );
  };
  const name = `${fileSlug(campaign)}-${kind === 'battle' ? `battle-${battle?.round ?? 0}` : kind === 'prologue' ? 'prologue' : 'so-far'}-ai-pack`;
  const downloadText = () => {
    saveFile(`${name}.md`, text, 'text/markdown');
    setStatus('Saved as a .md file.');
  };
  const downloadData = () => {
    if (!pack) return;
    saveFile(
      `${name}.json`,
      `${JSON.stringify(buildPackJson(data, pack.input, pack.options), null, 2)}\n`,
      'application/json',
    );
    setStatus('Saved as a .json file: the same material as data, for tools.');
  };

  return (
    <div className={ui.page}>
      <h2 id={titleId}>AI pack</h2>
      <p className={ui.muted}>
        One prompt with everything below. Give it to Claude in a chat; the chapter that comes back is imported with
        “Import chapters…” on the Timeline. The app itself calls no AI.
      </p>
      <p className={styles.leader}>
        ⚑ Leaders only. Hidden background goes in, each piece with the rule how far it may be told – and the notes only
        leaders can read stay out.
      </p>
      <fieldset className={styles.parts}>
        <legend>What for</legend>
        {KINDS.map(([k, label, hint]) => (
          <label key={k} className={`${choiceCss.choice} ${kind === k ? choiceCss.chosen : ''}`}>
            <input
              type="radio"
              name={`${ids}-kind`}
              checked={kind === k}
              disabled={k === 'battle' && battles.length === 0}
              onChange={() => choose(() => setKind(k))}
            />
            <span>
              {label}
              <small>{k === 'battle' && battles.length === 0 ? 'the campaign has no battle yet' : hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {kind === 'battle' && (
        <label className={ui.field} htmlFor={`${ids}-b`}>
          <span>Battle</span>
          <select
            id={`${ids}-b`}
            className={ui.select}
            value={battleId}
            onChange={(e) => choose(() => setBattleId(e.target.value))}
          >
            {battles.map((b) => (
              <option key={b.id} value={b.id}>
                {battleTitle(b)}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className={styles.parts}>
        <legend>What goes in</legend>
        <label className={`${choiceCss.choice} ${choiceCss.chosen}`}>
          <input type="checkbox" checked disabled readOnly />
          <span>
            {ALWAYS[kind][0]}
            <small>{ALWAYS[kind][1]}</small>
          </span>
        </label>
        {PARTS_OF[kind].map((p) => {
          const [label, hint] = OTHERWISE[kind][p] ?? PARTS[p];
          const n = g?.counts[p];
          return (
            <label key={p} className={`${choiceCss.choice} ${parts.has(p) ? choiceCss.chosen : ''}`}>
              <input
                type="checkbox"
                checked={parts.has(p)}
                onChange={() => choose(() => setParts((cur) => without(cur, p)))}
              />
              <span>
                {label}
                {n === undefined ? '' : ` (${n})`}
                <small>{hint}</small>
              </span>
            </label>
          );
        })}
      </fieldset>
      {!!g?.warbands.length && (
        <fieldset className={styles.parts}>
          <legend>Whose warriors</legend>
          {g.warbands.map((w) => (
            <label key={w.id} className={`${choiceCss.choice} ${leftOut.has(w.id) ? '' : choiceCss.chosen}`}>
              <input
                type="checkbox"
                checked={!leftOut.has(w.id)}
                onChange={() => choose(() => setLeftOut((cur) => without(cur, w.id)))}
              />
              <span>{w.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {!!g?.leaderNotes && (
        <p className={ui.muted}>
          {g.leaderNotes === 1 ? '1 leaders’ note stays out' : `${g.leaderNotes} leaders’ notes stay out`}
        </p>
      )}
      <fieldset className={choiceCss.who}>
        <legend>Language of the chapter</legend>
        {LANGS.map(([v, label]) => (
          <label key={v} className={`${choiceCss.choice} ${lang === v ? choiceCss.chosen : ''}`}>
            <input type="radio" name={`${ids}-lang`} checked={lang === v} onChange={() => choose(() => setLang(v))} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {error && (
        <p className={`${ui.message} ${ui.error}`} role="alert">
          {error}
        </p>
      )}
      {!g && !error && (
        <p className={ui.muted} role="status">
          {progress?.for === key ? `${progress.text}…` : 'Gathering the material…'}
        </p>
      )}
      {!!g?.warnings.length && (
        <ul className={ui.muted} aria-label="Gaps in the material">
          {g.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {g && (
        <>
          <div className={ui.field}>
            <label htmlFor={`${ids}-t`}>The prompt, as it will be copied</label>
            <textarea id={`${ids}-t`} className={`${ui.textarea} ${styles.prompt}`} rows={10} readOnly value={text} />
          </div>
          <p className={styles.size}>
            {size.chars.toLocaleString('en')} characters · about {size.words.toLocaleString('en')} words · about{' '}
            {size.tokens.toLocaleString('en')} tokens
          </p>
          {size.words > LONG_PACK && <p className={ui.message}>{SHORTER[kind]}</p>}
        </>
      )}
      {status && (
        <p className={ui.message} role="status">
          {status}
        </p>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} disabled={!g} onClick={downloadText}>
          Download .md
        </button>
        <button type="button" className={ui.buttonQuiet} disabled={!g} onClick={downloadData}>
          Download .json
        </button>
        <button type="button" className={ui.buttonQuiet} onClick={close}>
          Close
        </button>
        <button type="button" className={ui.button} disabled={!g} onClick={copy}>
          Copy prompt
        </button>
      </div>
    </div>
  );
}
