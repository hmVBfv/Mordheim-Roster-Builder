/* Starting a new warband (phase 3a), as the Roster Builder starts one: the
   warband from the list grouped by grade, its variant where it has one,
   and a name. The roster opens empty, with the starting gold to spend.

   For a campaign (Rob, 05.10.2026: "Enter a warband" → "New warband for
   this campaign", ?campaign=<id>): the warband is made as always, free
   under Warbands, and a copy is entered in the campaign at once; the copy
   opens. Campaigns stay apart from the warbands themselves. */
import { isVanillaWarband, warbandFacts } from '@mordheim/core';
import { Suspense, useId, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { errorText } from '../account/api.ts';
import { useCampaignName, useCampaignVanilla } from '../campaign/name.ts';
import { entered, type Entered } from '../campaign/entered.ts';
import { db, type StoredWarband } from '../db/db.ts';
import { newId } from '../db/ids.ts';
import { askForNew } from '../db/persist.ts';
import { storeErrorText } from '../db/unsaved.ts';
import { newOwnership } from '../sync/local.ts';
import { requestSync } from '../sync/runner.ts';
import { FORMAT } from '@mordheim/core';
import { useGameData } from '../game/useGameData.ts';
import { withAfflictions } from '../roster/tips.ts';
import { createWarband, newWarbandChoice } from '../roster/view.ts';
import ui from '../ui/ui.module.css';
import styles from './NewWarband.module.css';
import { useWarbandFinder, WarbandFinder, WarbandTable, type SchoolInfo } from './WarbandFinder.tsx';

function Form({ campaignId }: { campaignId: string | null }) {
  const data = useGameData();
  const [made, setMade] = useState<{ id: string; error: string } | null>(null);
  // a campaign that plays Vanilla Mordheim takes only the warbands of the rulebook (#167)
  const vanilla = useCampaignVanilla(campaignId);
  const facts = useMemo(
    () => warbandFacts(data).filter((f) => !vanilla || isVanillaWarband(data, f.key)),
    [data, vanilla],
  );
  const finder = useWarbandFinder(facts);
  // each school with its spells and what they do, for the bubble on its name (no lore)
  const schoolInfo = useMemo<Record<string, SchoolInfo>>(
    () =>
      Object.fromEntries(
        Object.entries(data.SPELLS).map(([key, school]) => [
          key,
          {
            name: school.name,
            tips: withAfflictions(
              data,
              school.spells
                .filter(([n]) => !n.startsWith('▸'))
                .map(([full, text]) => ({
                  name: full.replace(/\s*\([^)]*\)\s*$/, ''),
                  line: /\(([^)]*)\)\s*$/.test(full) ? `Difficulty ${/\(([^)]*)\)\s*$/.exec(full)![1]}` : 'Spell',
                  text,
                })),
            ),
          },
        ]),
      ),
    [data],
  );
  const [key, setKey] = useState('');
  const [sub, setSub] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [planner, setPlanner] = useState(false);
  const [trade, setTrade] = useState(false);
  const [plain, setPlain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const navigate = useNavigate();
  const ids = { sub: useId(), name: useId() };
  const listed = [...finder.shown, ...facts.filter((f) => f.key === key && !finder.shown.some((s) => s.key === f.key))];
  const choice = key ? newWarbandChoice(data, key) : null;
  const subtype = choice?.subtypes.find((x) => x.key === sub) ?? choice?.subtypes[0] ?? null;
  const gold = subtype?.gold ?? choice?.gold ?? 0;
  const fromRulebook = !!choice && isVanillaWarband(data, choice.key);

  const create = async () => {
    if (!choice) return;
    setBusy(true);
    setFailed(null);
    // a warband made for a Vanilla campaign plays Vanilla; elsewhere a warband of the rulebook may choose it (#167)
    const s = createWarband(
      data,
      choice.key,
      subtype?.key ?? null,
      name,
      planner && !campaignId,
      planner && !campaignId && trade,
      !!vanilla || (plain && fromRulebook),
    );
    const now = new Date().toISOString();
    const rec: StoredWarband = {
      id: newId(),
      name: s.name || choice.name,
      wb: choice.key,
      wbName: choice.name,
      state: s,
      format: FORMAT,
      createdAt: now,
      updatedAt: now,
      ...newOwnership('save'),
    };
    try {
      await db.warbands.add(rec);
    } catch (e) {
      setFailed(storeErrorText(e));
      setBusy(false);
      return;
    }
    void askForNew();
    requestSync();
    let open = rec.id;
    let joined: Entered | null = null;
    if (campaignId) {
      try {
        const { enterWarband } = await import('../campaign/enter.ts');
        const r = await enterWarband(data, campaignId, rec);
        open = r.id;
        joined = entered(r.campaign);
      } catch (e) {
        // the warband is made; entering it can wait for the connection
        setMade({ id: rec.id, error: errorText(e) });
        setBusy(false);
        return;
      }
    }
    // Back from the new roster leads to where the player came from, not to this form
    void navigate(`/warbands/${open}`, { replace: true, state: joined });
  };

  const fact = facts.find((f) => f.key === key);
  const options = choice && (
    <div className={styles.optionsBody}>
      {choice && choice.subtypes.length > 0 && (
        <label className={`${ui.field} ${styles.field}`} htmlFor={ids.sub}>
          <span>{choice.subtypeLabel?.replace(/:\s*$/, '') || 'Variant'}</span>
          <select
            id={ids.sub}
            className={ui.select}
            value={subtype?.key ?? ''}
            onChange={(e) => setSub(e.target.value)}
          >
            {choice.subtypes.map((x) => (
              <option key={x.key} value={x.key}>
                {x.name}
                {x.gold !== choice.gold ? ` (${x.gold} gc)` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={`${ui.field} ${styles.field}`} htmlFor={ids.name}>
        <span>Name</span>
        <input
          id={ids.name}
          className={ui.input}
          value={name}
          maxLength={80}
          autoComplete="off"
          placeholder={choice?.name ?? 'The name of your warband'}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {!campaignId && (
        <label className={`${ui.check} ${styles.option}`}>
          <input type="checkbox" checked={planner} onChange={(e) => setPlanner(e.target.checked)} />
          <span>
            <strong>A planner</strong>
            <small>
              To see what a strong late-game warband looks like: no gold limit (its value is shown), advances without
              experience (the experience they would need is shown). It does not take part in a campaign.
            </small>
          </span>
        </label>
      )}
      {!campaignId && planner && (
        <label className={`${ui.check} ${styles.option}`}>
          <input type="checkbox" checked={trade} onChange={(e) => setTrade(e.target.checked)} />
          <span>
            <strong>Open the Trading Post</strong>
            <small>
              To get rare items (a search needs no roll, a price you leave empty is the average); it can be switched
              later on the roster, under Warband.
            </small>
          </span>
        </label>
      )}
      {fromRulebook && !vanilla && (
        <label className={`${ui.check} ${styles.option}`}>
          <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
          <span>
            <strong>Vanilla Mordheim</strong>
            <small>
              Only the items and skills of the rulebook (Core): the Trading Post offers nothing else. Only Core warbands
              can play it. It can be switched off later under House rules.
            </small>
          </span>
        </label>
      )}
      <p className={ui.muted}>
        {!planner && <span>Starting gold: {gold} gc. </span>}
        {fact && (
          <span>
            Models: {fact.min}–{fact.max}.{' '}
          </span>
        )}
        {fact && <span>Heroes at the start: up to {fact.heroes}.</span>}
      </p>
    </div>
  );

  if (made && campaignId) {
    return (
      <div className={ui.page}>
        <p className={`${ui.message} ${ui.error}`} role="alert">
          Your warband is made and under Warbands, but it could not be entered yet: {made.error} Enter it from the
          campaign later.
        </p>
        <div className={ui.row}>
          <Link to={`/warbands/${made.id}`} className={ui.button} replace>
            Open the warband
          </Link>
          <Link to={`/campaign/${campaignId}`} className={ui.buttonQuiet} replace>
            To the campaign
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      className={ui.page}
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      {vanilla && <p className={ui.muted}>This campaign plays Vanilla Mordheim: only the warbands of the rulebook.</p>}
      <WarbandFinder facts={facts} finder={finder} schoolInfo={schoolInfo} />
      <WarbandTable
        shown={listed}
        sort={finder.sort}
        chosen={key}
        onChoose={(k) => {
          setKey(k);
          setSub(null);
        }}
        detail={options}
        schoolInfo={schoolInfo}
        filtered={finder.active}
      />
      {failed && (
        <p className={`${ui.message} ${ui.error}`} role="alert">
          {failed}
        </p>
      )}
      <div className={`${ui.actions} ${ui.stickyActions}`}>
        <Link to={campaignId ? `/campaign/${campaignId}` : '/warbands'} className={ui.buttonQuiet}>
          Cancel
        </Link>
        <button type="submit" className={ui.button} disabled={!choice || busy}>
          Start the warband
        </button>
      </div>
    </form>
  );
}

export function NewWarband() {
  const [params] = useSearchParams();
  const campaignId = params.get('campaign');
  const campaign = useCampaignName(campaignId);
  return (
    <section className={ui.page}>
      <h1>New warband</h1>
      {campaignId && (
        <p className={`${ui.card} ${ui.muted}`}>
          For {campaign ?? 'the campaign'}: the warband is yours under Warbands, free for other games; a copy of it is
          entered in the campaign at once, under its house rules, and that copy opens.
        </p>
      )}
      <Suspense fallback={<p className={ui.muted}>Loading the rules…</p>}>
        <Form campaignId={campaignId} />
      </Suspense>
    </section>
  );
}
