/* What the campaign map brings after the battle (K7), beside the exploration: the 1D3 shards of a battle won in a rich district, rolled and
   recorded here; the gate fee, booked on request, and the toll of the Middle Bridge, which the app only names. */
import * as core from '@mordheim/core';
import { DiceField, diceValues } from '../ui/DiceField.tsx';
import ui from '../ui/ui.module.css';
import styles from './Aftermath.module.css';
import { dropDraft, useDraft } from './draft.ts';
import type { ExploreActs } from './ExplorationStep.tsx';

const shardsText = (n: number) => `${n} shard${n === 1 ? '' : 's'}`;

function Shards({
  line,
  round,
  held,
  acts,
  draftKey,
}: {
  line: core.WinShardsLine;
  round: number;
  /** Shards in the stash. */
  held: number;
  acts: ExploreActs;
  draftKey: string | undefined;
}) {
  const [draft, setDraft] = useDraft<{ die: string[]; by: 'entered' | 'app' }>(draftKey, () => ({
    die: [''],
    by: 'entered',
  }));
  const value = diceValues(draft.die, 1);

  if (line.taken) {
    const { rolled, shards } = line.taken;
    const gone = held < shards;
    return (
      <div className={styles.recorded}>
        <p>
          <strong>✓ {line.name}:</strong> D6 {rolled.value[0]} → {shardsText(shards)} more
          {rolled.by === 'app' ? ' (rolled in the app)' : ''}.
        </p>
        {gone && <p className={ui.muted}>These shards are no longer all in the stash, so they cannot be taken back.</p>}
        <div className={ui.row}>
          <button
            type="button"
            className={ui.buttonQuiet}
            disabled={gone}
            onClick={() =>
              acts.edit((c) => core.clearWinShards(c, round, line.battle), `The shards of ${line.name} taken back.`)
            }
          >
            Undo the shards of {line.name}
          </button>
        </div>
      </div>
    );
  }

  const record = () => {
    if (!value) return;
    const text = `${line.name}: ${shardsText(core.d3Of(value[0]!))} into the stash.`;
    if (draftKey) dropDraft(draftKey);
    acts.edit((c) => core.recordWinShards(c, round, line.battle, { value, by: draft.by }), text);
  };
  return (
    // no frame of its own: six keys of 44 px need the full width of the step on a phone
    <div className={ui.stack} role="group" aria-label={`Abundance of Wyrdstone: ${line.name}`}>
      <p>
        <strong>Abundance of Wyrdstone: {line.name}.</strong> The winner of a battle here gains 1D3 shards on top of
        what he explores. Roll a D6: 1–2 is one shard, 3–4 two, 5–6 three.
      </p>
      <DiceField label="D6" n={1} value={draft.die} onChange={(die, by) => setDraft({ die, by: by ?? 'entered' })} />
      <div className={ui.row}>
        <button type="button" className={ui.button} disabled={!value} onClick={record}>
          {value ? `Take ${shardsText(core.d3Of(value[0]!))}` : 'Take the shards'}
        </button>
      </div>
    </div>
  );
}

export function DistrictGifts({
  round,
  held,
  acts,
  draftKey,
}: {
  round: number;
  held: number;
  acts: ExploreActs;
  draftKey: string | undefined;
}) {
  const shards = core.winShardsDue(acts.ctx, round);
  const fee = core.gateFeeHint(acts.ctx, round);
  const paid = core.gateFeePaid(acts.ctx, round);
  const toll = core.tollHint(acts.ctx);
  return (
    <>
      {shards.map((line) => (
        <Shards
          key={line.battle}
          line={line}
          round={round}
          held={held}
          acts={acts}
          draftKey={draftKey && `${draftKey}:shards:${line.battle}`}
        />
      ))}
      {fee && paid == null && (
        <div className={ui.stack}>
          <p className={ui.muted}>
            <strong>Gate fee:</strong> {fee.places.join(' and ')} {fee.places.length === 1 ? 'lies' : 'lie'} beyond the
            gates, and the warband has no foothold at a gate. {fee.gc} gc were due before the battle. Book them here, or
            leave it if you paid at the table and wrote it down yourself.
          </p>
          <div className={ui.row}>
            <button
              type="button"
              className={ui.buttonQuiet}
              onClick={() => acts.edit((c) => core.payGateFee(c, round), `Gate fee booked.`, { gold: 'keep' })}
            >
              Book {fee.gc} gc
            </button>
          </div>
        </div>
      )}
      {paid != null && (
        <div className={styles.recorded}>
          <p>
            <strong>✓ Gate fee:</strong> {paid} gc booked.
          </p>
          <div className={ui.row}>
            <button
              type="button"
              className={ui.buttonQuiet}
              onClick={() => acts.edit((c) => core.undoGateFee(c, round), 'Gate fee taken back.', { gold: 'keep' })}
            >
              Take the gate fee back
            </button>
          </div>
        </div>
      )}
      {toll && (
        <p className={ui.muted}>
          <strong>Toll:</strong> the warband controls the {toll.district}. If another warband crossed it to reach a
          battle, the toll brings {toll.dice} gc at the end of that game. The app does not book it.
        </p>
      )}
    </>
  );
}
