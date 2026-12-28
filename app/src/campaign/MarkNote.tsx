/* On the roster of a warband marked after the round's battle: something changed since, so the mark is behind what the roster says. A newer mark
   corrects the earlier – until the campaign has moved on. */
import type { WarbandState } from '@mordheim/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { previewChanges } from '../aftermath/changes.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { useGameData } from '../game/useGameData.ts';
import { versionState } from '../sync/versions.ts';
import ui from '../ui/ui.module.css';
import { inBackground } from '../ui/attempt.tsx';
import { campaignKey, type CampaignView } from './api.ts';

export function MarkNote({ rec, state }: { rec: StoredWarband; state: WarbandState }) {
  const data = useGameData();
  const id = rec.campaignId!;
  // the campaign as last seen (CampaignStage beside this asks for it anew)
  const view = useLiveQuery(async () => (await db.meta.get(campaignKey(id)))?.value as CampaignView | undefined, [id]);
  const tag = view?.enrolments.find((e) => e.warbandId === rec.id)?.tag;
  const mark = tag?.kind === 'after_battle' && tag.battleId && tag.round > view!.campaign.round ? tag : null;
  const [marked, setMarked] = useState<{ rev: number; state: WarbandState } | null>(null);
  const rev = mark?.rev;
  useEffect(() => {
    if (rev === undefined) return;
    let live = true;
    inBackground(
      versionState(data, rec.id, rev).then(
        (s) => {
          if (live) setMarked({ rev, state: s });
        },
        // without the server there is nothing to compare with
        () => undefined,
      ),
    );
    return () => {
      live = false;
    };
  }, [data, rec.id, rev]);
  if (!mark || marked?.rev !== mark.rev) return null;
  if (!previewChanges(data, marked.state, state, mark.battleId!, mark.round).length) return null;
  return (
    <div className={`${ui.card} ${ui.row}`} role="status">
      <span>Changed since the mark ·</span>
      <Link to={`/warbands/${rec.id}/aftermath/${mark.battleId}`} className={ui.buttonQuiet}>
        Mark again
      </Link>
    </div>
  );
}
