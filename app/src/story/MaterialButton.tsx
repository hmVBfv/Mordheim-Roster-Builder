/* The button "Story material (.md)" on a warband's story page (C6): its warriors' lives and what was said of them, as a file to hand to
   whoever writes. */
import type { WarbandState } from '@mordheim/core';
import { useState } from 'react';
import { errorText } from '../account/api.ts';
import type { StoredWarband } from '../db/db.ts';
import { useGameData } from '../game/useGameData.ts';
import { fileSlug, saveFile } from '../ui/files.ts';
import ui from '../ui/ui.module.css';

export function MaterialButton({ rec, state }: { rec: StoredWarband; state: WarbandState }) {
  const data = useGameData();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; error?: boolean } | null>(null);
  const make = async () => {
    const { storyMaterialOf } = await import('./material.ts');
    const { text, stale } = await storyMaterialOf(data, rec, state);
    saveFile(`${fileSlug(rec.name)}-story-material.md`, text, 'text/markdown');
    return stale
      ? 'Saved as a .md file. The campaign could not be reached, so what it knows is as last seen here, or missing.'
      : 'Saved as a .md file.';
  };
  const run = () => {
    setBusy(true);
    setSaid(null);
    make()
      .then((text) => setSaid({ text }))
      .catch((e: unknown) => setSaid({ text: errorText(e), error: true }))
      .finally(() => setBusy(false));
  };
  return (
    <div className={ui.stack}>
      <div className={ui.row}>
        <button type="button" className={ui.buttonQuiet} disabled={busy} onClick={run}>
          Story material (.md)
        </button>
        <span className={ui.muted}>
          All of it in one file, for whoever writes the story
          {rec.campaignId ? ': with your debriefs and the notes everyone can read.' : '.'}
        </span>
      </div>
      {said && (
        <p className={`${ui.message} ${said.error ? ui.error : ''}`} role={said.error ? 'alert' : 'status'}>
          {said.text}
        </p>
      )}
    </div>
  );
}
