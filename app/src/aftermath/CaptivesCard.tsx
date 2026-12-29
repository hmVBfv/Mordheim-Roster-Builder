/* Captives between two players (Serious Injuries, 61; package S8). Who holds somebody says here what becomes of him: a ransom or an exchange
   waits for the other player's answer, the rest stands at once. His own player answers here, and reads here if he never returned. The server
   keeps what was agreed; each side writes its own part into its own warband, with Undo (ADR 0005). */
import * as core from '@mordheim/core';
import { useId, useState } from 'react';
import { answerCaptive, dealCaptive, type CaptiveView } from '../battle/api.ts';
import { captiveLines, type CaptiveLine, type Settled } from '../battle/captives.ts';
import { getCampaign } from '../campaign/api.ts';
import { newId } from '../db/ids.ts';
import choice from '../ui/Choice.module.css';
import { DiceField, diceValues } from '../ui/DiceField.tsx';
import { attempt } from '../ui/attempt.tsx';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';
import styles from './Aftermath.module.css';

type Edit = (action: (ctx: core.Ctx) => core.WarbandState, text?: string, opts?: { gold?: 'settle' | 'keep' }) => void;

export interface CaptivesProps {
  cid: string;
  /** This warband, and what it is called. */
  wid: string;
  ctx: core.Ctx;
  edit: Edit;
  captives: readonly CaptiveView[];
  /** In the aftermath: the captives of this battle, settled ones too. On the roster: every open matter, of one's own men and of those held. */
  battleId?: string;
  /** "Settled at the table": how it ended, entered by hand. */
  byHand?: (uid: number) => void;
}

const WAY: Record<core.CaptiveWay, { label: string; note: string }> = {
  ransom: { label: 'Ask a ransom', note: 'His player accepts or rejects. He keeps his equipment.' },
  exchange: {
    label: 'Exchange him for one of yours',
    note: 'His player accepts or rejects. Both keep their equipment.',
  },
  sold: { label: 'Sell him to slavers', note: 'D6 × 5 gc, and you keep his equipment.' },
  zombie: { label: 'Kill him and gain a Zombie', note: 'You keep his equipment.' },
  sacrificed: { label: 'Sacrifice him', note: 'Your leader gains +1 experience, and you keep his equipment.' },
};

/** This warband's part of what was agreed, and what the notice says of it. */
function book(line: CaptiveLine): { text: string; action: (ctx: core.Ctx) => core.WarbandState } {
  const { name, warband, captor, uid, deal } = line.c as Settled;
  if (!line.ours)
    return {
      text:
        deal.kind === 'ransom'
          ? `Ransom of ${deal.gold} gc for ${name} booked.`
          : deal.kind === 'sold'
            ? `${name} sold for ${deal.gold} gc.`
            : deal.kind === 'zombie'
              ? `${name} rises as a Zombie.`
              : `${name} sacrificed; the leader gains +1 experience.`,
      action: (c) => core.bookCaptive(c, { ...deal, name, from: warband }),
    };
  if (deal.kind === 'exchange')
    return {
      text: `${name} exchanged for ${deal.swap?.name ?? 'a captive'}; he is back.`,
      action: (c) => core.bookExchange(c, { id: deal.id, uid, captors: captor, given: deal.swap?.name ?? 'a captive' }),
    };
  return {
    text:
      deal.kind === 'ransom'
        ? `${name} ransomed for ${deal.gold} gc; he is back.`
        : `${name} never returned: ${core.captiveLossText(deal.kind, captor)}.`,
    action: (c) => core.endCaptivity(c, uid, deal.kind, deal.gold, captor),
  };
}

/** How it stands, in a sentence. */
function standing({ c, ours, step }: CaptiveLine): string {
  const { deal, captor, warband } = c;
  const asks = deal?.kind === 'ransom' ? `${deal.gold} gc` : `${deal?.swap?.name ?? 'a captive'} in exchange`;
  if (ours && step === 'wait')
    return deal?.status === 'rejected'
      ? `You rejected their offer (${asks}). ${captor} may ask again, or decide without you.`
      : `Held by ${captor}. What becomes of him is theirs to say: an offer will stand here.`;
  if (ours && step === 'answer') return `${captor} ask ${asks}.`;
  if (step === 'decide')
    return deal?.status === 'rejected'
      ? `${warband} rejected your offer (${asks}). He is still in your hands.`
      : 'He is in your hands. What becomes of him?';
  if (step === 'asked') return `You ask ${asks}. ${warband} have not answered yet.`;
  if (!deal) return '';
  if (deal.kind === 'exchange') return `Exchanged for ${deal.swap?.name ?? 'a captive'}.`;
  if (deal.kind === 'ransom')
    return ours ? `Ransomed for ${deal.gold} gc.` : `${warband} paid ${deal.gold} gc for him.`;
  if (ours) return `Never returned: ${core.captiveLossText(deal.kind, captor)}. His equipment stays with them.`;
  const kept = deal.gear.length ? ' His equipment is yours.' : '';
  return deal.kind === 'sold'
    ? `Sold to slavers for ${deal.gold} gc.${kept}`
    : deal.kind === 'zombie'
      ? `Killed, and raised as a Zombie.${kept}`
      : `Sacrificed: your leader gains +1 experience.${kept}`;
}

const BOOK: Record<core.CaptiveWay, (ours: boolean) => string> = {
  ransom: (ours) => (ours ? 'Book the ransom' : 'Book the gold'),
  exchange: () => 'Book the exchange',
  sold: (ours) => (ours ? 'Write him off' : 'Book the sale'),
  zombie: (ours) => (ours ? 'Write him off' : 'Add the Zombie'),
  sacrificed: (ours) => (ours ? 'Write him off' : 'Book the experience'),
};

export function CaptivesCard({ cid, wid, ctx, edit, captives, battleId, byHand }: CaptivesProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const { ref, open, close } = useSheet('captive-fate');
  const [deciding, setDeciding] = useState<{ n: number; c: CaptiveView } | null>(null);
  const title = useId();
  const sheetTitle = useId();
  const lines = captiveLines(captives, wid, ctx.s).filter((l) =>
    battleId ? l.c.battleId === battleId : l.step !== 'done',
  );
  const purse = core.goldCurrent(ctx);

  const write = (line: CaptiveLine) => {
    const b = book(line);
    edit(b.action, b.text, { gold: 'keep' });
  };
  /** Tells the server, then reads the campaign as it stands now. A refusal is said by the app's notice: the line itself may be gone. */
  const send = (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    attempt(
      work().finally(async () => {
        await getCampaign(cid).catch(() => undefined);
        setBusy(null);
      }),
      'Nothing was agreed.',
    );
  };
  const answer = (line: CaptiveLine, accept: boolean) => {
    const deal = line.c.deal!;
    send(line.key, async () => {
      await answerCaptive(cid, line.c.battleId, deal.id, accept);
      if (accept) write(line);
    });
  };
  const decide = (c: CaptiveView, what: Decision) => {
    const id = newId();
    const { kind, gold = 0, d6 } = what;
    const line: CaptiveLine = { key: `${c.battleId}:${c.warbandId}:${c.uid}`, c, ours: false, step: 'book' };
    send(line.key, async () => {
      const v = await dealCaptive(cid, c, {
        id,
        by: wid,
        kind,
        ...(gold ? { gold } : {}),
        ...(d6 ? { d6 } : {}),
        ...(what.swap ? { swap: what.swap } : {}),
      });
      const now = v.captives?.find((x) => x.deal?.id === id && x.uid === c.uid && x.warbandId === c.warbandId);
      // nobody has to agree: it is written down at once
      if (now?.deal?.status === 'accepted') write({ ...line, c: now });
    });
  };

  return (
    <>
      {lines.length > 0 && (
        <section className={`${ui.card} ${styles.take}`} aria-labelledby={title} id="captives" tabIndex={-1}>
          <h2 id={title}>Captives</h2>
          <ul className={styles.captives}>
            {lines.map((l) => {
              const { c, ours, step } = l;
              const cost = c.deal?.kind === 'ransom' ? c.deal.gold : 0;
              const short = ours && cost > purse && !ctx.s.planner;
              const wait = busy === l.key;
              return (
                <li key={l.key} aria-label={c.name}>
                  <h3>{ours ? `${c.name}: captive of ${c.captor}` : `${c.name} (${c.warband})`}</h3>
                  <p>{standing(l)}</p>
                  {step === 'answer' && short && (
                    <p className={styles.warn}>
                      You have {purse} gc: {cost - purse} gc too little for this ransom.
                    </p>
                  )}
                  {step !== 'done' && (
                    <div className={ui.row}>
                      {(step === 'decide' || step === 'asked') && (
                        <button
                          type="button"
                          className={step === 'decide' ? ui.button : ui.buttonQuiet}
                          disabled={wait}
                          onClick={() => {
                            setDeciding((p) => ({ n: (p?.n ?? 0) + 1, c }));
                            open();
                          }}
                        >
                          {step === 'decide' ? 'Decide his fate…' : 'Change your mind…'}
                        </button>
                      )}
                      {step === 'answer' && (
                        <>
                          <button
                            type="button"
                            className={ui.button}
                            disabled={wait || short}
                            onClick={() => answer(l, true)}
                          >
                            {c.deal!.kind === 'ransom' ? `Pay ${cost} gc` : 'Agree to the exchange'}
                          </button>
                          <button
                            type="button"
                            className={ui.buttonQuiet}
                            disabled={wait}
                            onClick={() => answer(l, false)}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {step === 'book' && (
                        <button type="button" className={ui.button} onClick={() => write(l)}>
                          {BOOK[c.deal!.kind](ours)}
                        </button>
                      )}
                      {ours && step !== 'book' && byHand && (
                        <button type="button" className={ui.buttonQuiet} disabled={wait} onClick={() => byHand(c.uid)}>
                          Settled at the table…
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <SheetDialog dialogRef={ref} labelledBy={sheetTitle}>
        {deciding && (
          <FateForm
            key={deciding.n}
            c={deciding.c}
            ctx={ctx}
            titleId={sheetTitle}
            theirs={captives.filter(
              (x) =>
                x.warbandId === wid &&
                x.captorId === deciding.c.warbandId &&
                core.captiveSince(ctx.s, x.uid) === x.battleId &&
                x.held &&
                x.deal?.status !== 'accepted',
            )}
            close={close}
            onDecide={(d) => decide(deciding.c, d)}
          />
        )}
      </SheetDialog>
    </>
  );
}

interface Decision {
  kind: core.CaptiveWay;
  gold?: number;
  d6?: number;
  swap?: { battleId: string; uid: number };
}

/** The ways of rule 61, those closed to this warband with the reason. */
function FateForm({
  c,
  ctx,
  theirs,
  titleId,
  close,
  onDecide,
}: {
  c: CaptiveView;
  ctx: core.Ctx;
  /** Our own men in the hands of his warband. */
  theirs: CaptiveView[];
  titleId: string;
  close: ReturnType<typeof useSheet>['close'];
  onDecide: (d: Decision) => void;
}) {
  const [kind, setKind] = useState<core.CaptiveWay | null>(null);
  const [gold, setGold] = useState('');
  const [die, setDie] = useState<string[]>(['']);
  const [given, setGiven] = useState(theirs[0] ? `${theirs[0].battleId}:${theirs[0].uid}` : '');
  const goldId = useId();
  const swapId = useId();
  const d6 = diceValues(die, 1)?.[0];
  const swap = theirs.find((x) => `${x.battleId}:${x.uid}` === given);
  const problem = (w: core.CaptiveWay) =>
    w === 'exchange' && !theirs.length ? `${c.warband} hold none of yours` : core.captiveWayProblem(ctx, w);
  const what: Decision | null =
    kind === 'ransom'
      ? Number(gold) > 0
        ? { kind, gold: Number(gold) }
        : null
      : kind === 'exchange'
        ? swap
          ? { kind, swap: { battleId: swap.battleId, uid: swap.uid } }
          : null
        : kind === 'sold'
          ? d6
            ? { kind, d6 }
            : null
          : kind
            ? { kind }
            : null;
  const offer = !kind || core.CAPTIVE_OFFERS.includes(kind);
  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        if (what) close(() => onDecide(what));
      }}
    >
      <div>
        <h2 id={titleId}>What becomes of {c.name}?</h2>
        <p className={ui.muted}>
          He is of {c.warband}. A ransom or an exchange waits for their answer; the rest is final at once.
        </p>
      </div>
      <fieldset className={choice.who}>
        <legend className={ui.muted}>His fate</legend>
        {core.captiveWays(ctx).map((w) => {
          const why = problem(w);
          return (
            <label key={w} className={`${choice.choice} ${kind === w ? choice.chosen : ''}`}>
              <input
                type="radio"
                name="captive-fate"
                checked={kind === w}
                disabled={!!why}
                onChange={() => setKind(w)}
              />
              <span>
                {WAY[w].label}
                <small>{why ? `Not now: ${why}.` : WAY[w].note}</small>
              </span>
            </label>
          );
        })}
      </fieldset>
      {kind === 'ransom' && (
        <div className={ui.field}>
          <label htmlFor={goldId}>Your price, in gc</label>
          <input
            id={goldId}
            className={ui.input}
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            value={gold}
            onChange={(e) => setGold(e.target.value.replace(/\D/g, ''))}
          />
        </div>
      )}
      {kind === 'exchange' && (
        <div className={ui.field}>
          <label htmlFor={swapId}>In return for</label>
          <select id={swapId} className={ui.select} value={given} onChange={(e) => setGiven(e.target.value)}>
            {theirs.map((x) => (
              <option key={`${x.battleId}:${x.uid}`} value={`${x.battleId}:${x.uid}`}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {kind === 'sold' && (
        <>
          <DiceField label="D6 of the slavers" n={1} value={die} onChange={setDie} />
          {d6 && <p>They pay {d6 * core.SLAVER_GC} gc.</p>}
        </>
      )}
      <div className={ui.actions}>
        <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className={ui.button} disabled={!what}>
          {offer ? 'Send the offer' : 'Do it'}
        </button>
      </div>
    </form>
  );
}
