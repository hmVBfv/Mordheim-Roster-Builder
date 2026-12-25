/* The Lore tab of the Library (ADR 0023): the setting's regions, factions and groups as a read-only catalogue
   (data/lore.json). "Add" copies an entry into the person's own Library – a faction or group as a faction, a region
   as an idea about a campaign – where it can be changed freely.
   The list is long (232 entries), so an entry is its name and one line until it is opened, and the search stays under the header. */
import { CrestImage } from '../art/Crest.tsx';
import { loreCrest } from '../art/crests.ts';
import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { errorText } from '../account/api.ts';
import { useOnline } from '../app/SyncState.tsx';
import { newId } from '../db/ids.ts';
import ui from '../ui/ui.module.css';
import { putFaction, putIdea } from './api.ts';
import styles from './Library.module.css';
import {
  ancestors,
  inPlace,
  loadLore,
  LORE_KINDS,
  loreText,
  placeOptions,
  searchLore,
  type Lore,
  type LoreEntry,
  type LoreKind,
} from './lore.ts';
import { useLibrary } from './useLibrary.ts';
import { attempt } from '../ui/attempt.tsx';

/** Where an entry lies: a region under what contains it (Ostermark › Mordheim), a group or faction where it comes from. */
function whereLine(lore: Lore, e: LoreEntry): string {
  if (e.kind === 'region') {
    const up = ancestors(lore, e.id);
    return up.length ? `In ${up.map((a) => a.name).join(' › ')}` : '';
  }
  const nameOf = (id: string) => lore.entries.find((x) => x.id === id)?.name ?? id;
  return e.regions?.length
    ? `From ${e.regions.map((r) => [...ancestors(lore, r).slice(-1), { name: nameOf(r) }].map((a) => a.name).join(' › ')).join(' · ')}`
    : '';
}

/** One entry: its name and one line; the rest is drawn only while it is open. */
function LoreCard({
  lore,
  entry: e,
  kept,
  blocked,
  onAdd,
  onTag,
}: {
  lore: Lore;
  entry: LoreEntry;
  kept: boolean;
  blocked: boolean;
  onAdd: () => void;
  onTag: (tag: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const crest = loreCrest(e.id);
  const where = open ? whereLine(lore, e) : '';
  return (
    <li className={styles.lore}>
      <details open={open} onToggle={(ev) => setOpen(ev.currentTarget.open)}>
        <summary className={`${ui.fold} ${styles.loreLine}`}>
          <span className={styles.loreWords}>
            <strong>{e.name}</strong>
            <span className={styles.loreStatus}>{e.status}</span>
          </span>
          {crest && <CrestImage slug={crest} size={40} />}
        </summary>
        {open && (
          <div className={styles.loreBody}>
            <div className={styles.loreWhere}>
              <span className={styles.chip}>{LORE_KINDS.find((k) => k.kind === e.kind)!.label.replace(/s$/, '')}</span>
              {where && <p className={styles.where}>{where}</p>}
            </div>
            <p className={styles.excerpt}>{e.text}</p>
            {e.tags && e.tags.length > 0 && (
              <div className={styles.tags} aria-label="Tags">
                {e.tags.map((t) => (
                  <button key={t} type="button" className={styles.tag} title={lore.tags[t]} onClick={() => onTag(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.sources}>
              <span>Source</span>
              {e.source.map((s) => (
                <a
                  key={s}
                  className={styles.source}
                  href={lore.sources[s]!.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {lore.sources[s]!.title}
                </a>
              ))}
            </div>
            <div className={ui.row}>
              <button
                type="button"
                className={ui.buttonQuiet}
                disabled={kept || blocked}
                aria-label={kept ? `${e.name} is in the Library` : `Add ${e.name} to the Library`}
                onClick={onAdd}
              >
                {kept ? 'In your Library' : 'Add to Library'}
              </button>
            </div>
          </div>
        )}
      </details>
    </li>
  );
}

export function LoreTab({ notify }: { notify: (t: string) => void }) {
  const online = useOnline();
  const { items, setItems, error } = useLibrary();
  const [lore, setLore] = useState<Lore | null>(null);
  const [kind, setKind] = useState<LoreKind | null>(null);
  const [place, setPlace] = useState('');
  const [query, setQuery] = useState('');
  const asked = useDeferredValue(query.trim());
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    attempt(loadLore().then(setLore), 'The lore could not be loaded.');
  }, []);
  const bar = useRef<HTMLDivElement>(null);
  // the search is at hand anywhere in the list: what it finds is shown from its first entry on, not from where the list stood
  useLayoutEffect(() => {
    const first = bar.current?.nextElementSibling;
    if (!bar.current || !first) return;
    const hidden = bar.current.getBoundingClientRect().bottom - first.getBoundingClientRect().top;
    if (hidden > 0) window.scrollBy(0, -hidden - 16);
  }, [asked, kind, place]);

  const have = new Set((items ?? []).filter((i) => i.kind === 'faction' || i.kind === 'idea').map((i) => i.name));
  const add = async (e: LoreEntry) => {
    if (!lore) return;
    setBusy(e.id);
    setProblem(null);
    try {
      const text = loreText(e, lore);
      const saved =
        e.kind === 'region'
          ? await putIdea(newId(), e.name, { text: `${e.status}\n\n${text}`, topic: 'campaign' })
          : await putFaction(newId(), e.name, { de: e.de, status: e.status, lore: text });
      setItems((cur) => [saved, ...(cur ?? [])]);
      notify(`${e.name} is in your Library now.`);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const shown = lore
    ? searchLore(
        lore.entries.filter((e) => (!kind || e.kind === kind) && inPlace(lore, e, place)),
        asked,
      )
    : [];
  const places = lore ? placeOptions(lore) : [];
  return (
    <section className={ui.page} aria-labelledby="lore-title">
      <h2 id="lore-title" className={styles.title}>
        Lore
      </h2>
      <p className={ui.muted}>
        Places, powers and groups of the Mordheim setting, summarised from mordheimer.net with their source. Add one to
        your Library to make it your own and change it freely; the catalogue itself stays as it is.
      </p>
      <div className={ui.row} role="group" aria-label="Show">
        <button type="button" className={ui.buttonQuiet} aria-pressed={kind === null} onClick={() => setKind(null)}>
          All
        </button>
        {LORE_KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            className={ui.buttonQuiet}
            aria-pressed={kind === k.kind}
            onClick={() => setKind(k.kind)}
          >
            {k.label}
          </button>
        ))}
      </div>
      {places.length > 0 && (
        <label className={ui.field}>
          <span className={ui.muted}>Place</span>
          <select className={ui.select} value={place} aria-label="Place" onChange={(ev) => setPlace(ev.target.value)}>
            <option value="">anywhere in the world</option>
            {places.map((o) => (
              <option key={o.id} value={o.id}>{`${'– '.repeat(o.depth)}${o.name}`}</option>
            ))}
          </select>
        </label>
      )}
      <div className={styles.loreList}>
        <div ref={bar} className={styles.loreSearch}>
          <label className={ui.field}>
            <span className={ui.muted}>Search the lore</span>
            <input
              type="search"
              className={ui.input}
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              placeholder="chaos, dwarfs, Norse …"
            />
          </label>
        </div>
        {(error || problem) && (
          <p className={ui.message} role="status">
            {problem ?? error}
          </p>
        )}
        {!lore && <p className={ui.muted}>Loading the lore…</p>}
        {lore && asked && shown.length === 0 && (
          <p className={ui.muted}>
            Nothing in the lore matches “{asked}”. A word is found in any form (hide finds hiding); try a tag such as
            chaos, undead or dwarfs.
          </p>
        )}
        {lore && (
          <ul className={styles.list} aria-label="Lore">
            {shown.map((e) => (
              <LoreCard
                key={e.id}
                lore={lore}
                entry={e}
                kept={have.has(e.name)}
                blocked={!online || !!error || busy !== null}
                onAdd={() => void add(e)}
                onTag={setQuery}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
