/* A warrior's life (phase 4b2; concept.md 4.6): his profile, then what
   happened to him and what was written about it, in order – derived by
   core from the changes the marks froze, the protocol, and the notes that
   mention him. The marks and the notes live on the campaign server; a
   warband outside a campaign, or a device that cannot reach it, still gets
   the life the save itself tells. */
import * as core from '@mordheim/core';
import type { GameData, LifeEntry, LifeMark, LifeNote, WarbandState } from '@mordheim/core';
import { useEffect, useMemo, useState } from 'react';
import { errorText } from '../account/api.ts';
import { cachedCampaign, readWarband } from '../campaign/api.ts';
import type { StoredWarband } from '../db/db.ts';
import {
  cachedNotes,
  getNotes,
  besideName,
  debriefOf,
  isSealed,
  momentOf,
  noteName,
  type Mention,
  type Note,
} from '../notes/api.ts';
import { Empty } from '../art/Pixels.tsx';
import ui from '../ui/ui.module.css';
import type { Person } from './people.ts';
import { PROFILE_FIELDS } from './people.ts';
import styles from './Story.module.css';
import { inBackground } from '../ui/attempt.tsx';

interface Sources {
  marks: LifeMark[];
  notes: LifeNote[];
  partial: string | null;
  loading: boolean;
}

/** What the server knows of this warband: its marks (with the changes they froze) and the notes that mention a warrior. */
export function useLifeSources(rec: StoredWarband, uid: number | string | null, name: string): Sources {
  const cid = rec.campaignId ?? null;
  const [got, setGot] = useState<{
    uid: number | string;
    marks: LifeMark[];
    notes: LifeNote[];
    partial: string | null;
  } | null>(null);
  useEffect(() => {
    if (uid == null || !cid) return;
    let live = true;
    inBackground(
      (async () => {
        const rounds = new Map<string, number>(
          ((await cachedCampaign(cid))?.battles ?? []).map((b) => [b.id, b.round]),
        );
        // a Hired Sword has no number a note could name: he is known by his name (battle/sides.ts)
        const isHim = (m: Mention) =>
          m.warbandId === rec.id && (typeof uid === 'number' ? m.uid === uid : m.uid === 0 && m.name === name);
        const mine = (notes: Note[]): LifeNote[] =>
          notes.flatMap((n) => {
            if (isSealed(n) || !n.mentions.some(isHim)) return [];
            return [
              {
                id: n.id,
                round: n.battleId ? (rounds.get(n.battleId) ?? null) : null,
                text: besideName(n) ?? n.text,
                ...((momentOf(n) || debriefOf(n)) && { moment: noteName(n), turn: n.turn }),
                kind: n.kind,
                author: n.author,
                at: n.createdAt,
              },
            ];
          });
        const cached = await cachedNotes(cid);
        if (live && cached)
          setGot((g) => ({
            uid,
            marks: g?.uid === uid ? g.marks : [],
            notes: mine(cached.notes),
            partial: g?.partial ?? null,
          }));
        let partial: string | null = null;
        let marks: LifeMark[] = [];
        let notes = cached ? mine(cached.notes) : [];
        try {
          const w = await readWarband(cid, rec.id);
          // the newest mark of each battle: a correction replaces the mark before it
          const byRound = new Map<number, (typeof w.tags)[number]>();
          for (const t of w.tags)
            if (t.kind === 'after_battle' && (!byRound.get(t.round) || byRound.get(t.round)!.createdAt <= t.createdAt))
              byRound.set(t.round, t);
          marks = [...byRound.values()]
            .sort((a, b) => a.round - b.round)
            .map((t) => ({ round: t.round, changes: (t.changes ?? []) as LifeMark['changes'] }));
        } catch (e) {
          partial = `The marked changes are missing: ${errorText(e)}`;
        }
        try {
          notes = mine((await getNotes(cid)).notes);
        } catch (e) {
          partial ??= `Notes that mention him are as last seen: ${errorText(e)}`;
        }
        if (live) setGot({ uid, marks, notes, partial });
      })(),
    );
    return () => {
      live = false;
    };
  }, [cid, rec.id, uid, name]);
  if (uid == null || !cid) return { marks: [], notes: [], partial: null, loading: false };
  if (!got || got.uid !== uid) return { marks: [], notes: [], partial: null, loading: true };
  return { marks: got.marks, notes: got.notes, partial: got.partial, loading: false };
}

function Entry({ e }: { e: LifeEntry }) {
  return (
    <li>
      <small>
        {core.lifeLabel(e.round)}
        {e.moment ? ` · ${e.moment}` : e.kind === 'note' && e.by ? ` · note by ${e.by}` : ''}
      </small>
      <span>{e.kind === 'note' && !e.moment ? `“${e.text}”` : e.text}</span>
      {e.why && <p className={styles.why}>{e.why}</p>}
      {e.unexplained && <small className={styles.flag}>⚠ no cause found, and not explained yet</small>}
    </li>
  );
}

/** The inside of the sheet. */
export function Life({
  data,
  rec,
  state,
  who,
  onProfile,
  close,
}: {
  data: GameData;
  rec: StoredWarband;
  state: WarbandState;
  who: Person;
  onProfile: (() => void) | null;
  close: () => void;
}) {
  const src = useLifeSources(rec, who.uid, who.name);
  const life = useMemo(
    () => core.lifeOf(data, state, { uid: who.uid, marks: src.marks, notes: src.notes }),
    [data, state, who.uid, src.marks, src.notes],
  );
  // until he has a story of his own, the page's description of his unit stands in its place
  const shown = { ...who.profile, text: who.profile.text || who.lore };
  const filled = [
    ...PROFILE_FIELDS.filter((f) => shown[f.key as keyof typeof shown]).map((f) => ({
      key: f.key,
      label: f.label,
      value: String(shown[f.key as keyof typeof shown]),
    })),
    ...(who.profile.faction ? [{ key: 'faction', label: 'Faction', value: who.profile.faction }] : []),
  ];
  return (
    <div className={ui.page}>
      <h2 id="life-title">{who.name}</h2>
      <p className={ui.muted}>{who.sub}</p>
      {filled.length > 0 && (
        <dl className={styles.profile} aria-label="Profile">
          {filled.map((f) => (
            <div key={f.key}>
              <dt>{f.label}</dt>
              <dd>
                {f.value}
                {f.key === 'text' && !who.profile.text && (
                  <small className={ui.noteLine}>
                    The warband designer’s description, as on Mordheimer; write your own to replace it.
                  </small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {src.loading && <p className={ui.muted}>Looking up what the campaign knows…</p>}
      {src.partial && (
        <p className={ui.message} role="status">
          {src.partial}
        </p>
      )}
      {life.length === 0 && !src.loading && (
        <Empty scene="fire" title="Nothing recorded yet.">
          Battles, wounds, advances and the notes that mention him gather here.
        </Empty>
      )}
      {life.length > 0 && (
        <ul className={styles.life} aria-label="Life">
          {life.map((e) => (
            <Entry key={e.key} e={e} />
          ))}
        </ul>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={close}>
          Close
        </button>
        {onProfile && (
          <button type="button" className={ui.buttonQuiet} onClick={onProfile}>
            Edit the profile
          </button>
        )}
      </div>
    </div>
  );
}
