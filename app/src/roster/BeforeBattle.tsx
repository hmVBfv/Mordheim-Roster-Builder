/* What is rolled before the next battle (Rob, 28.12.2026), in the order it counts: the supplies a warrior cannot fight without, the tests that
   come back before every battle – after these nobody else leaves, so the rating is settled – then the Old Battle Wound, the Tarot cards and the
   runes. In a campaign each is made once for a battle; without one (`free`) as often as the player likes. What comes after a battle is in the
   post-battle sequence (aftermath/EffectRolls.tsx). */
import * as core from '@mordheim/core';
import { useState } from 'react';
import { Done, Due } from '../aftermath/EffectRolls.tsx';
import type { DutyActs } from '../aftermath/DutiesStep.tsx';
import rolls from '../aftermath/EffectRolls.module.css';
import { DiceField, diceValues } from '../ui/DiceField.tsx';
import ui from '../ui/ui.module.css';

/** The settled rolls of this round that belong before the battle. Without a campaign they pile up: only the last of each is shown. */
function settledBefore(ctx: core.Ctx, round: number, free: boolean): core.EffectRoll[] {
  const all = core.effectRolls(ctx, round).filter((r) => core.effectRollWhen(ctx.data, r) === 'before');
  if (!free) return all;
  const base = (id: string) => id.replace(/#\d+$/, '').replace(/^(effect:\d+):\d+$/, '$1');
  return all.filter((r, i) => !all.slice(i + 1).some((x) => base(x.id) === base(r.id)));
}

function RuneRoll({
  acts,
  round,
  smith,
  free,
}: {
  acts: DutyActs;
  round: number;
  smith: core.Runesmith;
  free: boolean;
}) {
  const bearers = core.runeBearers(acts.ctx, round);
  const [rune, setRune] = useState('');
  const [uid, setUid] = useState('');
  const [item, setItem] = useState('');
  const [dice, setDice] = useState(['', '']);
  const [by, setBy] = useState<'entered' | 'app'>('entered');
  const chosen = smith.known.find((r) => r.full === rune) ?? (smith.known.length === 1 ? smith.known[0] : undefined);
  const bearer = bearers.find((b) => String(b.uid) === uid);
  const rolled = diceValues(dice, 2);
  const input: core.RuneInput = {
    smith: smith.uid,
    rune: chosen?.full ?? '',
    uid: bearer?.uid ?? -1,
    item,
    roll: rolled ? { value: rolled, by } : undefined,
  };
  const problem = core.runeProblem(acts.ctx, round, input, free);
  return (
    <fieldset className={rolls.roll}>
      <legend>Runes: {smith.name}</legend>
      <label className={ui.field}>
        <span>Rune</span>
        <select className={ui.input} value={chosen?.full ?? ''} onChange={(e) => setRune(e.target.value)}>
          {smith.known.length > 1 && <option value="">Choose…</option>}
          {smith.known.map((r) => (
            <option key={r.full} value={r.full}>
              {r.name} ({r.difficulty}+)
            </option>
          ))}
        </select>
      </label>
      {chosen && <p>{chosen.text}</p>}
      <label className={ui.field}>
        <span>Whose item</span>
        <select
          className={ui.input}
          value={uid}
          onChange={(e) => {
            setUid(e.target.value);
            setItem('');
          }}
        >
          <option value="">Choose…</option>
          {bearers.map((b) => (
            <option key={b.uid} value={b.uid}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <label className={ui.field}>
        <span>Item</span>
        <select className={ui.input} value={item} disabled={!bearer} onChange={(e) => setItem(e.target.value)}>
          <option value="">Choose…</option>
          {bearer?.items.map((i) => (
            <option key={i.key} value={i.key}>
              {i.name}
            </option>
          ))}
        </select>
      </label>
      <DiceField
        label="2D6, die"
        n={2}
        value={dice}
        onChange={(v, b) => {
          setDice(v);
          setBy(b ?? 'entered');
        }}
      />
      {problem && rolled && <p role="alert">{problem}</p>}
      <div className={ui.actions}>
        <button
          type="button"
          className={ui.button}
          disabled={!!problem}
          onClick={() => {
            acts.edit((c) => core.inscribeRune(c, round, input, free), 'Rune rolled.', { gold: 'keep' });
            setItem('');
            setDice(['', '']);
          }}
        >
          Inscribe
        </button>
      </div>
    </fieldset>
  );
}

export function BeforeBattle({ acts, free }: { acts: DutyActs; free: boolean }) {
  const { ctx } = acts;
  const round = core.pbRound(ctx);
  const due = core.effectTestsDue(ctx, round, free).filter((l) => l.when === 'before');
  const smiths = core.runesmiths(ctx, round, free);
  const done = settledBefore(ctx, round, free);
  if (!due.length && !done.length && !smiths.length) return null;
  const leaving = due.filter((l) => l.kind === 'supply' || l.kind === 'effect');
  const rest = due.filter((l) => l.kind === 'wound' || l.kind === 'tarot');
  const open = due.length + smiths.filter((s) => s.left > 0 && !free).length;
  const uncounted = (ctx.s.campaign?.battles ?? []).some(
    (b) => Number(b.round) === round && !(b as { xpAwarded?: boolean }).xpAwarded,
  );
  const line = (l: core.EffectLine) => <Due key={l.id} acts={acts} round={round} line={l} free={free} />;
  return (
    <details className={`${ui.card} ${ui.stack}`} aria-label="Before the next battle">
      <summary className={ui.fold}>
        {free ? 'Before a battle' : 'Before the next battle'}
        {open > 0 && ` · ${open === 1 ? '1 roll' : `${open} rolls`}`}
      </summary>
      <div className={ui.stack}>
        <p className={rolls.when}>Right before the battle, from the top.</p>
        {!free && uncounted && (
          <p role="note">
            The aftermath of the last battle is not finished: finish it first, gear and recruits included.
          </p>
        )}
        {done.map((r) => (
          <Done key={r.id} acts={acts} round={round} roll={r} />
        ))}
        {leaving.map(line)}
        {!free && (
          <p className={rolls.when}>
            {leaving.length
              ? 'After these rolls the rating is settled.'
              : `Warband rating ${core.totalRating(ctx)}: confirm your version on the battle’s page.`}
          </p>
        )}
        {rest.map(line)}
        {smiths
          .filter((s) => s.left > 0)
          .map((s) => (
            <RuneRoll key={s.uid} acts={acts} round={round} smith={s} free={free} />
          ))}
      </div>
    </details>
  );
}
