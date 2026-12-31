/* One warband, to read and to change (phase 3a). Every change is an action
   of core, saved on this device at once; the notice after it offers "Undo"
   instead of asking first (docs/ui.md §1.6). */
import { Crest } from '../art/Crest.tsx';
import { ModelsTile } from '../roster/ModelsTile.tsx';
import { WarbandEffects, WarbandMarks } from '../roster/WarbandEffects.tsx';
import { BeforeBattle } from '../roster/BeforeBattle.tsx';
import { StashSection } from '../roster/StashSection.tsx';
import * as core from '@mordheim/core';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useAftermathBack } from '../aftermath/back.ts';
import { type StoredWarband } from '../db/db.ts';
import { storeErrorText } from '../db/unsaved.ts';
import { useGameData } from '../game/useGameData.ts';
import { FallenList } from '../roster/Fallen.tsx';
import { Board } from '../roster/Board.tsx';
import { Panel, PanelAction, PanelLink } from '../roster/Panel.tsx';
import { usePrinting } from '../roster/Print.tsx';
import type { UnitActs } from '../roster/Detail.tsx';
import { AdvanceSheet, TakenSheet, type AdvanceChoice, type Correction } from '../roster/AdvanceSheet.tsx';
import { advanceAction, advanceView, takenOf } from '../roster/advance.ts';
import { EquipmentSheet } from '../roster/EquipmentSheet.tsx';
import { AwaySheet, awayReasons, type AwayAsk } from '../roster/AwaySheet.tsx';
import { AddEffectSheet, EffectRollSheet, type EffectFor } from '../roster/EffectSheets.tsx';
import { injuryEnv } from '../roster/injury.ts';
import { CaptiveSheet, InjuriesSheet, InjurySheet, type InjuryFor } from '../roster/InjurySheet.tsx';
import { markRole, markView, mutationView } from '../roster/chaos.ts';
import { MarkSheet, MutationSheet } from '../roster/ChaosSheets.tsx';
import { equipmentView } from '../roster/equipment.ts';
import { houseView } from '../roster/house.ts';
import { ExpSheet, MoreMenSheet, NameSheet, RecruitSheet, type ExpSetting, type Naming } from '../roster/sheets.tsx';
import { moreMenText, moreMenVerdict, moreMenView } from '../roster/men.ts';
import { RemoveWarband } from '../roster/RemoveWarband.tsx';
import { useEditor } from '../roster/useEditor.ts';
import { ConflictBanner } from '../sync/ConflictBanner.tsx';
import { useWarbandRecord } from '../sync/local.ts';
import { makeCopy, makePlannerCopy } from '../sync/versions.ts';
import { ShareSheet } from '../share/ShareSheet.tsx';
import { useSession } from '../account/session.ts';
import { useNotice } from '../ui/Notice.tsx';
import type { Gone, Quick } from '../ui/swipe/quick.ts';
import { FLAVOUR } from '../flavour.ts';
import { CampaignName, CampaignStage, InCampaign } from '../campaign/InCampaign.tsx';
import { takeStage } from '../campaign/stage.ts';
import { OwnRatingLine } from '../campaign/RatingLines.tsx';
import { rosterView, type HireView, type WarriorView } from '../roster/view.ts';
import { IconEdit } from '../ui/icons.tsx';
import { Empty } from '../art/Pixels.tsx';
import ui from '../ui/ui.module.css';
import { UndoToast } from '../ui/UndoToast.tsx';
import { useSheet } from '../ui/useSheet.ts';
import headCss from '../roster/Head.module.css';
import controlsCss from '../roster/Controls.module.css';
import { BackLink } from '../ui/BackLink.tsx';
import { TipWord } from '../ui/Tip.tsx';
import { WORTH_TIP } from '../roster/worth.ts';
import { useCaptives } from '../aftermath/useCaptives.ts';

/** Few warbands have a man in captivity: the card comes when one does. */
const CaptivesCard = lazy(() => import('../aftermath/CaptivesCard.tsx').then((m) => ({ default: m.CaptivesCard })));

function RosterBody({ rec }: { rec: StoredWarband }) {
  const data = useGameData();
  const ed = useEditor(data, rec);
  const session = useSession();
  const [shareNotice, notify] = useNotice();
  // in no campaign no round moves on, so a returning test may be rolled any time
  const free = !(FLAVOUR === 'campaign' && rec.campaignId);
  const v = useMemo(() => rosterView(data, ed.state, free), [data, ed.state, free]);
  const ctx = useMemo(() => core.ctxOf(data, ed.state), [data, ed.state]);
  // from the first battle on, equipment changes at the Trading Post and
  // nothing a warrior leaves behind is refunded (V4–V7)
  const locked = core.tradeLocked(ctx);
  const houseOn = useMemo(() => houseView(data, ed.state).count, [data, ed.state]);
  const navigate = useNavigate();
  // "Print the roster" (Export) comes here and prints once
  const location = useLocation();
  const asked = !!(location.state as { print?: boolean } | null)?.print;
  const { printing, print } = usePrinting();
  useEffect(() => {
    if (!asked) return;
    void navigate('.', { replace: true, state: null });
    setTimeout(print, 100);
  }, [asked, navigate, print]);
  const { ref: eqRef, open: openEqSheet, close: closeEq } = useSheet('equipment');
  const [eqOf, setEqOf] = useState<number | null>(null);
  const eqView = eqOf != null ? equipmentView(ctx, eqOf) : null;
  const trade = `/warbands/${rec.id}/trade`;
  const { ref: advRef, open: openAdvSheet, close: closeAdv } = useSheet('advance');
  const [advOf, setAdvOf] = useState<{ key: number; id: number | string } | null>(null);
  const advView = advOf ? advanceView(ctx, advOf.id) : null;
  const { ref: takenRef, open: openTakenSheet, close: closeTaken } = useSheet('taken-out');
  const [takenFor, setTakenFor] = useState<{ id: number | string; name: string } | null>(null);
  const openAdvance = (id: number | string) => {
    setAdvOf((p) => ({ key: (p?.key ?? 0) + 1, id }));
    openAdvSheet();
  };

  /* Injuries (V1): one roll, one action of core, from the card or the menu. */
  const { ref: injRef, open: openInjSheet, close: closeInj } = useSheet('injury');
  const { ref: fxRef, open: openFxSheet, close: closeFx } = useSheet('effect');
  const { ref: fxRollRef, open: openFxRollSheet, close: closeFxRoll } = useSheet('effect-roll');
  const [fxFor, setFxFor] = useState<(EffectFor & { key: number }) | null>(null);
  const [fxLine, setFxLine] = useState<string | null>(null);
  const [injFor, setInjFor] = useState<(InjuryFor & { key: number }) | null>(null);
  const openInjury = (w: InjuryFor) => {
    setInjFor((p) => ({ ...w, key: (p?.key ?? 0) + 1 }));
    openInjSheet();
  };
  const addEffectFor = (who: EffectFor) => {
    setFxFor((p) => ({ ...who, key: (p?.key ?? 0) + 1 }));
    openFxSheet();
  };
  const addWarbandEffect = () => addEffectFor({ kind: 'warband', name: v.name });
  const rollFor = (lineId: string) => {
    setFxLine(lineId);
    openFxRollSheet();
  };
  // the notice names the effect and the change that goes with it, so a slip is seen at once
  const removeEffect = (id: number) => {
    const e = core.allEffects(ctx.s).find((x) => x.effect.id === id)?.effect;
    if (!e) return;
    const change = core.modText(e.mod);
    ed.edit(
      (c) => core.removeEffect(c, id),
      `${core.effectName(data, e)} removed${change ? `, ${change} with it` : ''}.`,
    );
  };
  const effectActs = (who: EffectFor) => ({
    addEffect: () => addEffectFor(who),
    removeEffect,
    rollEffect: rollFor,
  });
  const injureWarrior = (w: WarriorView, dice?: string) => {
    if (!w.hero) {
      // the sheet speaks of the group, also where the row is called by its one man
      openInjury({ kind: 'hench', uid: w.uid, name: w.givenName || w.type, men: w.men });
      return;
    }
    const m = ctx.s.models.find((x) => x.uid === w.uid);
    if (!m) return;
    const env = injuryEnv(ctx, m);
    const by = env.attacker
      ? [env.attacker.name, env.attacker.wb && `(${env.attacker.wb})`].filter(Boolean).join(' ')
      : null;
    openInjury({ kind: 'hero', uid: w.uid, name: w.name, env, by, dice });
  };
  const { ref: injuriesRef, open: openInjuriesSheet, close: closeInjuries } = useSheet('injuries');
  const [injuriesOf, setInjuriesOf] = useState<number | null>(null);
  const { ref: mutRef, open: openMutSheet, close: closeMut } = useSheet('mutation');
  const [mutOf, setMutOf] = useState<number | null>(null);
  const mutView = mutOf != null ? mutationView(ctx, mutOf) : null;
  const { ref: markRef, open: openMarkSheet, close: closeMark } = useSheet('mark');
  const [markKey, setMarkKey] = useState(0);
  const mView = markView(ctx);
  const { ref: menRef, open: openMenSheet, close: closeMen } = useSheet('men');
  const [menFor, setMenFor] = useState<{ key: number; uid: number } | null>(null);
  const menView = menFor ? moreMenView(ctx, menFor.uid) : null;
  const openMen = (uid: number) => {
    setMenFor((p) => ({ key: (p?.key ?? 0) + 1, uid }));
    openMenSheet();
  };
  const { ref: captiveRef, open: openCaptiveSheet, close: closeCaptive } = useSheet('captive');
  const [captiveOf, setCaptiveOf] = useState<{ key: number; uid: number; name: string; by: string } | null>(null);
  const settleByHand = (w: WarriorView) => {
    setCaptiveOf((p) => ({ key: (p?.key ?? 0) + 1, uid: w.uid, name: w.name, by: w.captive ?? '' }));
    openCaptiveSheet();
  };
  // in a campaign his captors say on the server what they want for him; the card above the warriors has it
  // his own men in others' hands, and those this warband holds: both have a matter to settle here
  const captives = useCaptives(FLAVOUR === 'campaign' ? rec.campaignId : null).filter(
    (c) => c.warbandId === rec.id || c.captorId === rec.id,
  );
  const openCaptive = (w: WarriorView) => {
    const card = captives.some(
      (c) => c.warbandId === rec.id && c.uid === w.uid && core.captiveSince(ctx.s, w.uid) === c.battleId,
    )
      ? document.getElementById('captives')
      : null;
    if (!card) {
      settleByHand(w);
      return;
    }
    card.scrollIntoView?.({ block: 'center' });
    card.focus({ preventScroll: true });
  };
  const injuriesView =
    injuriesOf != null ? (v.heroes.concat(v.henchmen).find((w) => w.uid === injuriesOf) ?? null) : null;

  /* An advance as chosen in the sheet: the matching action of core. */
  const applyAdvance = (id: number | string, c: AdvanceChoice, text: string) => ed.edit(advanceAction(id, c), text);

  const correct = (id: number | string, c: Correction, text: string) =>
    ed.edit((x) => {
      if (typeof id === 'string') {
        if (c.kind === 'stat') return core.removeHsAdvance(x, id, c.stat);
        if (c.kind === 'skill') return core.removeHsSkillAt(x, id, c.index);
        if (c.kind === 'spell') return core.removeHsSpell(x, id, c.index);
        return core.hsSpellReduce(x, id, c.index, -1);
      }
      if (c.kind === 'stat') return core.removeAdvance(x, id, c.stat);
      if (c.kind === 'skill') return core.removeSkill(x, id, c.index);
      if (c.kind === 'spell') return core.removeSpell(x, id, c.index);
      return core.spellReduce(x, id, c.index, -1);
    }, text);

  const { ref: nameRef, open: openNameSheet, close: closeName } = useSheet('name');
  const [naming, setNaming] = useState<Naming | null>(null);
  const { ref: expRef, open: openExpSheet, close: closeExp } = useSheet('experience');
  const [expSet, setExpSet] = useState<ExpSetting | null>(null);
  const { ref: recruitRef, open: openRecruit, close: closeRecruit } = useSheet('recruit');
  const { ref: awayRef, open: openAwaySheet, close: closeAway } = useSheet('away');
  const [away, setAway] = useState<AwayAsk | null>(null);
  // the warrior just recruited, for the board to open and show
  const [recruit, setRecruit] = useState<{ key: string; n: number } | null>(null);

  // a new key each time, so the form starts from the value it is given
  const askName = (n: Omit<Naming, 'key'>) => {
    setNaming((prev) => ({ ...n, key: (prev?.key ?? 0) + 1 }));
    openNameSheet();
  };
  const askExp = (who: string, xp: NonNullable<WarriorView['xp']>, save: (v: number) => void) => {
    setExpSet((prev) => ({
      key: (prev?.key ?? 0) + 1,
      who,
      value: xp.value,
      steps: xp.steps.map((s) => s.at),
      min: xp.min,
      max: xp.max,
      save,
    }));
    openExpSheet();
  };

  // switched to "Misses next battle" by hand: why is asked, never guessed
  const askAway = (who: string, codes: string[], save: (why: string) => void) => {
    setAway((prev) => ({
      key: (prev?.key ?? 0) + 1,
      who,
      reasons: awayReasons(data, codes),
      shared: !!ed.state.campaign?.on,
      save,
    }));
    openAwaySheet();
  };

  const dismissMan = (w: WarriorView, i: number) =>
    ed.edit((c) => core.dismissMan(c, w.uid, i), `${w.men[i]!.name} leaves ${w.name}.`, {
      gold: locked ? 'keep' : 'settle',
    });

  const manSheet = (w: WarriorView, i: number) => {
    const m = w.men[i]!;
    askName({
      title: m.name,
      label: `Name of this man of ${w.name}`,
      value: m.named ? m.name : '',
      fallback: m.name,
      race: core.modelNameRace(ctx, w.uid),
      save: (nm) => ed.edit((c) => core.setMemberName(c, w.uid, i, nm), 'Name saved.'),
      extra: w.count > 1 ? { label: 'Dismiss him', run: () => dismissMan(w, i) } : undefined,
    });
  };

  /* What the opened warrior's buttons do (Detail.tsx): the ⋯ menu's items now stand in his sections. */
  const storyOf = (uid: number | string) => `/warbands/${rec.id}/story?who=${uid}`;
  const cardOf = (uid: number | string) => `/warbands/${rec.id}/export#tts-${uid}`;
  const askTaken = (id: number | string, name: string) => {
    setTakenFor({ id, name });
    openTakenSheet();
  };

  const warriorActs = (w: WarriorView): UnitActs => {
    const m = ctx.s.models.find((x) => x.uid === w.uid);
    const mv = mutationView(ctx, w.uid);
    const role = markRole(ctx, w.uid);
    const mk = ctx.s.mark ? core.markName(ctx, ctx.s.mark) : '';
    const bears = !!m?.caster;
    const chaos: UnitActs['chaos'] = [];
    if (mv)
      chaos.push({
        label: mv.label,
        run: () => {
          setMutOf(w.uid);
          openMutSheet();
        },
      });
    // a Hero who may be made a Wizard for gold: a button for it and for taking it back
    if (w.wizard) {
      const on = w.wizard.on,
        cost = w.wizard.cost;
      chaos.push({
        label: on ? 'No longer a Wizard' : `Make a Wizard · +${cost} gc`,
        run: () =>
          ed.edit(
            (c) => core.setWizard(c, w.uid, !on),
            on ? `${w.name} is no Wizard any more.` : `${w.name} is a Wizard now; choose his spell.`,
          ),
      });
    }
    // the upgrade a unit may buy for gold (Black Orc Blood of the Young'un): a button for it and for giving it back
    if (w.upgrade) {
      const { name, cost, on, block, tips } = w.upgrade;
      chaos.push({
        label: on ? `Give up ${name}` : `${name} · +${cost} gc`,
        disabled: !on && !!block,
        why: !on && block ? block : undefined,
        tips: on ? undefined : tips,
        run: () =>
          ed.edit(
            (c) => core.setUnitUpgrade(c, w.uid, !on),
            on ? `${w.name} gives up ${name}.` : `${w.name} has ${name}.`,
          ),
      });
    }
    if (role === 'seer')
      chaos.push({
        label: 'Mark of Chaos…',
        run: () => {
          setMarkKey((k) => k + 1);
          openMarkSheet();
        },
      });
    else if (role === 'chief' && mk) {
      chaos.push({
        label: bears ? 'Give up the Mark' : `Take the ${mk.split(' — ')[0]}`,
        run: () =>
          ed.edit(
            (c) => core.setCaster(c, w.uid, !bears),
            bears ? `${w.name} no longer bears the Mark.` : `${w.name} takes the Mark.`,
          ),
      });
    }
    const acts: UnitActs = {
      xp: (d) => ed.edit((c) => core.setModelExp(c, w.uid, w.exp + d)),
      setXp: () => {
        if (w.xp)
          askExp(w.name, w.xp, (v) => ed.edit((c) => core.setModelExp(c, w.uid, v), `${w.name}: experience ${v}.`));
      },
      ...(v.campaign
        ? { battles: (d: number) => ed.edit((c) => core.setModelBattles(c, w.uid, Math.max(0, w.battles + d))) }
        : {}),
      advance: () => openAdvance(w.uid),
      injury: () => injureWarrior(w),
      ...effectActs({ kind: 'model', uid: w.uid, name: w.name, men: w.men }),
      captive: () => openCaptive(w),
      addMan: () => {
        if (w.addMan && 'cost' in w.addMan) openMen(w.uid);
      },
      man: (i) => manSheet(w, i),
      dismissMan: w.hero ? undefined : (i) => dismissMan(w, i),
      lead: w.canLead ? () => ed.edit((c) => core.setLeader(c, w.uid), `${w.name} leads the warband.`) : undefined,
      // his own list until his first battle, then the Trading Post (Rob, 02.10.2026)
      equipSheet: w.fought
        ? undefined
        : () => {
            setEqOf(w.uid);
            openEqSheet();
          },
      equipLink: w.fought ? `${trade}#give` : undefined,
      rename: (nm) => ed.edit((c) => core.setModelName(c, w.uid, nm || w.type), 'Name saved.'),
      editName: () =>
        askName({
          title: w.hero ? `Name of this ${w.type}` : 'Name of the group',
          label: 'Name',
          value: w.givenName,
          fallback: w.type,
          race: core.modelNameRace(ctx, w.uid),
          save: (nm) => ed.edit((c) => core.setModelName(c, w.uid, nm || w.type), 'Name saved.'),
        }),
      nameLabel: w.hero ? `Name of this ${w.type}` : 'Name of the group',
      nameValue: w.givenName,
      story: storyOf(w.uid),
      card: cardOf(w.uid),
      taken: w.xp ? takenOf(ctx, w.uid) : null,
      correctTaken: w.xp ? () => askTaken(w.uid, w.name) : undefined,
      learnSpell: (name) =>
        ed.edit(
          (c) => {
            const m = c.s.models.find((x) => x.uid === w.uid);
            return m && core.magicOfModel(c, m)
              ? core.addSpellFromAdvance(c, w.uid, name)
              : core.addSpell(c, w.uid, name);
          },
          `${w.name} chose the spell ${core.spellLabel(name)}.`,
        ),
      // a captive takes part in nothing until he is back
      participation:
        w.captive != null
          ? undefined
          : (v) => {
              const set = (why?: string) =>
                ed.edit(
                  (c) => core.setParticipation(c, w.uid, { ...v, ...(why === undefined ? {} : { why }) }),
                  v.sitsOut
                    ? `${w.name} stays out of battles until switched back.`
                    : v.miss > 0
                      ? `${w.name} misses the next ${v.miss === 1 ? 'battle' : `${v.miss} battles`}.`
                      : `${w.name} takes part again.`,
                );
              const inj = ed.state.models.find((m) => m.uid === w.uid)?.inj ?? [];
              if (v.miss > 0 && !v.sitsOut && !w.missGames)
                askAway(
                  w.name,
                  inj.map((j) => j.code ?? ''),
                  set,
                );
              else set();
            },
      correctInjuries:
        w.injuries.length || w.missGames
          ? () => {
              setInjuriesOf(w.uid);
              openInjuriesSheet();
            }
          : undefined,
      chaos,
      // a Hero is written off with the D66 on 11, a henchman with the D6 on 1 (#194)
      outOfAction: w.hero
        ? w.captive == null
          ? () => injureWarrior(w, '11')
          : undefined
        : () => openInjury({ kind: 'hench', uid: w.uid, name: w.name, men: w.men, dice: '1' }),
      leave: w.fought
        ? {
            label: 'Dismiss – his equipment goes to the stash',
            run: () =>
              ed.edit((c) => core.dismissWarrior(c, w.uid), `${w.name} dismissed; his equipment is in the stash.`, {
                gold: 'keep',
              }),
          }
        : locked
          ? // a recruit who has not fought: his hire is undone, at its price
            {
              label: 'Remove from the roster – he has not fought',
              run: () =>
                ed.edit((c) => core.removeUnit(c, w.uid), `${w.name} removed from the roster; his price is back.`),
            }
          : {
              label: 'Remove from the roster',
              run: () => ed.edit((c) => core.dismissWarrior(c, w.uid), `${w.name} removed from the roster.`),
            },
    };
    return { ...acts, quick: warriorQuick(w, acts) };
  };

  /* The gestures of a warrior's row (ui/swipe/): a group takes a man more or less, a Hero a point of experience more or less, and
     the long pull is the same as leaving the warband. */
  const warriorQuick = (w: WarriorView, acts: UnitActs): UnitActs['quick'] => {
    const menu: Quick[] = [{ label: 'Rename', run: acts.editName }];
    // as the card: an advance needs experience, and a captive has how it ended in the place of the injury
    if (w.xp) menu.push({ label: 'Advance', run: acts.advance });
    if (w.captive == null) menu.push({ label: 'Injury', run: acts.injury });
    const gone: Gone = { label: acts.leave.label, run: acts.leave.run, safe: 'undo' };
    if (w.hero) {
      const { xp } = w;
      const exp = (d: number) =>
        ed.edit((c) => core.setModelExp(c, w.uid, w.exp + d), `${w.name}: experience ${w.exp + d}.`);
      return {
        more:
          xp && (xp.max == null || xp.value < xp.max)
            ? { short: 'Exp +1', label: 'Experience +1', run: () => exp(1) }
            : undefined,
        less: xp && xp.value > xp.min ? { short: 'Exp −1', label: 'Experience −1', run: () => exp(-1) } : undefined,
        gone,
        menu,
      };
    }
    if (w.addMan && 'cost' in w.addMan) menu.push({ label: 'More men…', run: acts.addMan! });
    const v = moreMenView(ctx, w.uid);
    const oneMore = () => {
      if (!v) return;
      const roll = v.veterans?.roll ?? null;
      // the sheet asks for the veterans roll, or says why nobody joins
      if (moreMenVerdict(v, 1, roll)) {
        openMen(w.uid);
        return;
      }
      ed.edit(
        (c) => {
          const s = roll != null ? core.setVeteransRoll(c, roll) : c.s;
          return core.addMen(core.ctxOf(data, s), w.uid, 1);
        },
        moreMenText(v, 1, []),
      );
    };
    const last = w.men[w.count - 1];
    return {
      more: v ? { short: '+1 man', label: `+ 1 man · ${v.each} gc`, run: oneMore } : undefined,
      less: w.count > 1 && last ? { short: '−1 man', label: '− 1 man', run: () => dismissMan(w, last.i) } : undefined,
      gone,
      menu,
    };
  };

  const hireActs = (h: HireView): UnitActs => {
    const hs = h.kind === 'Hired Sword';
    const acts: UnitActs = {
      xp: (d) => ed.edit((c) => core.setHsExp(c, h.uid, h.exp + d)),
      setXp: () => {
        if (h.xp)
          askExp(h.name, h.xp, (v) => ed.edit((c) => core.setHsExp(c, h.uid, v), `${h.name}: experience ${v}.`));
      },
      advance: () => openAdvance(h.uid),
      injury: () => openInjury({ kind: 'hire', uid: h.uid, name: h.name, lostOn: core.hireLostOn(ctx, h.uid) }),
      ...effectActs({ kind: 'hire', uid: h.uid, name: h.name }),
      rename: (nm) => ed.edit((c) => (hs ? core.setHsName(c, h.uid, nm) : core.setDpName(c, h.uid, nm)), 'Name saved.'),
      editName: () =>
        askName({
          title: `Name of this ${h.type}`,
          label: 'Name',
          value: h.name === h.type ? '' : h.name,
          fallback: h.type,
          // a Dramatis Persona has a name of her or his own
          race: hs ? core.hireNameRace(ctx, h.uid) : undefined,
          save: (nm) =>
            ed.edit((c) => (hs ? core.setHsName(c, h.uid, nm) : core.setDpName(c, h.uid, nm)), 'Name saved.'),
        }),
      nameLabel: `Name of this ${h.type}`,
      nameValue: h.name === h.type ? '' : h.name,
      story: storyOf(h.uid),
      card: cardOf(h.uid),
      taken: hs ? takenOf(ctx, h.uid) : null,
      correctTaken: hs ? () => askTaken(h.uid, h.name) : undefined,
      learnSpell: hs
        ? (name) =>
            ed.edit((c) => core.addHsSpell(c, h.uid, name), `${h.name} chose the spell ${core.spellLabel(name)}.`)
        : undefined,
      chaos: [],
      leave: {
        label: 'Dismiss — upkeep ends',
        run: () =>
          ed.edit((c) => core.dismissHire(c, h.uid, hs ? 'hs' : 'dp'), `${h.name} is dismissed.`, {
            gold: locked ? 'keep' : 'settle',
          }),
      },
    };
    return { ...acts, quick: hireQuick(h, acts) };
  };

  const hireQuick = (h: HireView, acts: UnitActs): UnitActs['quick'] => {
    const menu: Quick[] = [{ label: 'Rename', run: acts.editName }];
    // a Dramatis Personae gains no experience: no advance, no injury button and no pull for a point
    const { xp } = h;
    if (xp) menu.push({ label: 'Advance', run: acts.advance }, { label: 'Injury', run: acts.injury });
    const exp = (d: number) =>
      ed.edit((c) => core.setHsExp(c, h.uid, h.exp + d), `${h.name}: experience ${h.exp + d}.`);
    return {
      more:
        xp && (xp.max == null || xp.value < xp.max)
          ? { short: 'Exp +1', label: 'Experience +1', run: () => exp(1) }
          : undefined,
      less: xp && xp.value > xp.min ? { short: 'Exp −1', label: 'Experience −1', run: () => exp(-1) } : undefined,
      gone: { label: acts.leave.label, run: acts.leave.run, safe: 'undo' },
      menu,
    };
  };
  const actsOf = (u: WarriorView | HireView): UnitActs => ('hero' in u ? warriorActs(u) : hireActs(u));
  const stash = locked ? (ctx.s.stash?.items ?? []).reduce((n, it) => n + (Number(it.qty) || 0), 0) : 0;
  const shareOn = FLAVOUR === 'campaign' && session.status === 'in';
  const aftermath = useAftermathBack(rec.id);

  return (
    <section className={headCss.page}>
      <header className={headCss.head}>
        {aftermath && <BackLink to={aftermath.to}>{aftermath.label}</BackLink>}
        <div className={headCss.titleRow}>
          <Crest wb={rec.wb} subtype={ed.state.subtype as string | null | undefined} size={96} />
          <h1>{v.name}</h1>
          <button
            type="button"
            className={ui.iconButton}
            aria-label="Rename the warband"
            onClick={() =>
              askName({
                title: 'Name of the warband',
                label: 'Name',
                value: v.name,
                fallback: v.type,
                save: (nm) => ed.edit((c) => core.setWarbandName(c, nm), 'Name saved.'),
              })
            }
          >
            <IconEdit />
          </button>
        </div>
        <p className={headCss.sub}>
          {v.type}
          {v.planner ? ' · Planner' : ''}
          {v.campaign ? ` · ${v.campaign}` : ''}
          {houseOn > 0 && (
            <>
              {' '}
              ·{' '}
              <Link to={`/warbands/${rec.id}/house`} className={headCss.houseLink}>
                ⚖ {houseOn} house rule{houseOn > 1 ? 's' : ''}
              </Link>
            </>
          )}
          {FLAVOUR === 'campaign' && rec.campaignId && <CampaignName id={rec.campaignId} onNotice={notify} />}
        </p>
        <dl className={headCss.tiles}>
          {v.planner ? (
            <div className={`${headCss.tile} ${headCss.tileGold}`}>
              <dt>Value</dt>
              <dd>{v.value} gc</dd>
            </div>
          ) : (
            <div className={`${headCss.tile} ${headCss.tileGold}`}>
              <dt>Gold</dt>
              <dd>{v.gold} gc</dd>
            </div>
          )}
          <div className={headCss.tile}>
            <dt>Rating</dt>
            <dd>{v.rating}</dd>
          </div>
          <ModelsTile models={v.models} max={v.maxModels} bonus={v.maxBonus} />
          {v.planner ? (
            <div className={headCss.tile}>
              <dt>Exp needed</dt>
              <dd>{v.plannerExp}</dd>
            </div>
          ) : (
            <div className={headCss.tile}>
              <dt>
                <TipWord label="Worth" tips={[{ name: 'Worth', line: '', text: WORTH_TIP }]} />
              </dt>
              <dd>{v.worth}</dd>
            </div>
          )}
          {!v.planner && Number(ctx.s.stash?.wyrd) > 0 && (
            <div className={headCss.tile}>
              <dt>Wyrdstone</dt>
              <dd>{Number(ctx.s.stash?.wyrd)}</dd>
            </div>
          )}
        </dl>
        <WarbandMarks
          ctx={ctx}
          onAdd={addWarbandEffect}
          onRemove={(id) => ed.edit((c) => core.removeEffect(c, id), 'Warband effect removed.')}
          free={free}
        />
        <BeforeBattle acts={{ ctx, edit: ed.edit }} free={free} />
        <div
          className={`${controlsCss.toolbar} ${shareOn ? controlsCss.toolbarShare : ''}`}
          role="group"
          aria-label="Warband actions"
        >
          <button type="button" className={`${controlsCss.btn} ${controlsCss.primary}`} onClick={openRecruit}>
            + Recruit
          </button>
          <Link to={`/warbands/${rec.id}/hire`} className={controlsCss.btn}>
            Hire
          </Link>
          <Link to={trade} className={controlsCss.btn} aria-label={stash ? `Trade, stash ${stash}` : 'Trade'}>
            Trade
            {stash > 0 && (
              <span className={headCss.badge} aria-hidden="true">
                {stash}
              </span>
            )}
          </Link>
          {shareOn && (
            <ShareSheet
              data={data}
              rec={rec}
              state={ed.state}
              onNotice={notify}
              buttonClass={`${controlsCss.btn} ${controlsCss.half}`}
            />
          )}
          <Link
            to={`/warbands/${rec.id}/export`}
            className={shareOn ? `${controlsCss.btn} ${controlsCss.half}` : controlsCss.btn}
          >
            Export
          </Link>
        </div>
      </header>
      <ConflictBanner data={data} rec={rec} />
      {FLAVOUR === 'campaign' && rec.campaignId && (
        <CampaignStage
          rec={rec}
          state={ed.state}
          onTake={(round) =>
            ed.edit((c) => takeStage(c, round), `Stage: ${core.roundLabel(round)}, as the campaign.`, { gold: 'keep' })
          }
        />
      )}
      {captives.length > 0 && (
        <Suspense fallback={null}>
          <CaptivesCard
            cid={rec.campaignId!}
            wid={rec.id}
            ctx={ctx}
            edit={ed.edit}
            captives={captives}
            byHand={(uid) => {
              const w = v.heroes.concat(v.henchmen).find((x) => x.uid === uid);
              if (w) settleByHand(w);
            }}
          />
        </Suspense>
      )}
      {FLAVOUR === 'campaign' && rec.campaignId && <OwnRatingLine campaignId={rec.campaignId} warbandId={rec.id} />}
      {v.planner && (
        <p className={`${ui.card} ${ui.muted}`}>
          A planner: no gold limit, and advances without experience – each warrior shows the experience they would need.
          It does not take part in a campaign.
        </p>
      )}
      {v.warnings.length > 0 && (
        <ul className={`${ui.card} ${headCss.warnings}`} aria-label="Warnings">
          {v.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <Board
        v={v}
        acts={actsOf}
        printing={printing}
        reveal={recruit}
        founding={!locked}
        after={
          <>
            {v.heroes.length + v.henchmen.length + v.hires.length === 0 && (
              <Empty scene="fire" title="No warriors yet.">
                {v.planner
                  ? 'Recruit your Heroes and Henchmen: a planner has no gold limit.'
                  : `Recruit your Heroes and Henchmen: ${v.gold} gc to spend.`}
              </Empty>
            )}
            <WarbandEffects ctx={ctx} onAdd={addWarbandEffect} />
            {locked && (
              <StashSection
                ctx={ctx}
                onGive={(h, to) => ed.edit((c) => core.giveItem(c, h.from, to, h.goods).state, `${h.name} given.`)}
              />
            )}
            <FallenList f={v.fallen} />
          </>
        }
        panel={
          <Panel
            actions={
              <>
                {v.planner && (
                  <PanelAction
                    title="Trading Post"
                    note={v.plannerTrade ? 'Open – tap to close' : 'Closed – tap to open'}
                    run={() =>
                      ed.edit(
                        (c) => core.setPlannerTrade(c, !v.plannerTrade),
                        v.plannerTrade
                          ? 'The Trading Post is closed.'
                          : 'The Trading Post is open: rare items can be had.',
                      )
                    }
                  />
                )}
                <PanelAction
                  title="Make a copy"
                  note="Same men, a new warband"
                  run={() => {
                    makeCopy(rec, ed.state).then(
                      (id) => navigate(`/warbands/${id}`),
                      (e: unknown) => notify(storeErrorText(e)),
                    );
                  }}
                />
                {!v.planner && (
                  <PanelAction
                    title="Copy to the planner"
                    note="Same men, no gold limit, Trading Post open"
                    run={() => {
                      makePlannerCopy(data, rec, ed.state).then(
                        (id) => navigate(`/warbands/${id}`),
                        (e: unknown) => notify(storeErrorText(e)),
                      );
                    }}
                  />
                )}
              </>
            }
            foot={
              <>
                {/* entered in a campaign: it leaves the campaign before it can be removed */}
                {FLAVOUR === 'campaign' && rec.campaignId ? (
                  <InCampaign rec={rec} onNotice={notify} />
                ) : (
                  <RemoveWarband rec={rec} onNotice={notify} />
                )}
              </>
            }
          >
            <PanelLink
              to={`/warbands/${rec.id}/house`}
              title="House rules"
              note={houseOn > 0 ? `${houseOn} on` : 'Off'}
            />
            {(ctx.s.campaign?.on || rec.campaignId) && (
              <PanelLink to={`/warbands/${rec.id}/districts`} title="Districts" note="Footholds on the map" />
            )}
            <PanelLink to={`/warbands/${rec.id}/story`} title="Story" note="Prologue, interludes, profiles" />
            {FLAVOUR === 'campaign' && rec.ownerId && (
              <PanelLink
                to={`/warbands/${rec.id}/versions`}
                title="Versions"
                note={rec.serverRev ? `Every saved state · ${rec.serverRev}` : 'Every saved state'}
              />
            )}
          </Panel>
        }
      />

      <NameSheet dialogRef={nameRef} close={closeName} naming={naming} />
      <ExpSheet dialogRef={expRef} close={closeExp} setting={expSet} />
      <AwaySheet dialogRef={awayRef} close={closeAway} ask={away} />
      <AdvanceSheet
        dialogRef={advRef}
        close={closeAdv}
        view={advView && advOf ? { ...advView, key: advOf.key } : null}
        onApply={(c, text) => {
          if (advOf) applyAdvance(advOf.id, c, text);
        }}
      />
      <TakenSheet
        dialogRef={takenRef}
        close={closeTaken}
        name={takenFor?.name ?? ''}
        taken={takenFor ? takenOf(ctx, takenFor.id) : null}
        onRemove={(c, text) => {
          if (takenFor) correct(takenFor.id, c, text);
        }}
      />
      <AddEffectSheet
        dialogRef={fxRef}
        close={closeFx}
        ctx={ctx}
        who={fxFor}
        onAdd={(target, input, label) =>
          ed.edit((c) => core.addEffect(c, target, input), `${label} added.`, { gold: 'keep' })
        }
      />
      <EffectRollSheet
        dialogRef={fxRollRef}
        close={closeFxRoll}
        ctx={ctx}
        lineId={fxLine}
        free={free}
        onSettle={(round, id, input) =>
          ed.edit((c) => core.resolveEffectRoll(c, round, id, input, free), 'Roll recorded.', { gold: 'keep' })
        }
      />
      <InjurySheet
        dialogRef={injRef}
        close={closeInj}
        who={injFor}
        twice={core.faerieCursed(ctx.s)}
        onApply={(r, text) => {
          if (injFor) {
            const id = injFor.uid;
            ed.edit((c) => core.injure(c, id, r), text, { gold: 'keep' });
          }
        }}
      />
      <MutationSheet
        dialogRef={mutRef}
        close={closeMut}
        view={mutView}
        onSet={(key, n, name) => {
          if (mutOf != null) {
            const uid = mutOf;
            ed.edit((c) => core.setMutationCount(c, uid, key, n), undefined, {
              book: `${mutView?.name ?? ''}: ${name} ×${n}`,
            });
          }
        }}
      />
      <MarkSheet
        dialogRef={markRef}
        close={closeMark}
        view={mView ? { ...mView, key: markKey } : null}
        onApply={(mark, text) => ed.edit((c) => core.setMark(c, mark), text)}
      />
      <MoreMenSheet
        dialogRef={menRef}
        close={closeMen}
        view={menView && menFor ? { ...menView, key: menFor.key } : null}
        onAdd={(n, roll, names, text) => {
          if (!menFor) return;
          const uid = menFor.uid;
          ed.edit((c) => {
            const s1 = roll != null ? core.setVeteransRoll(c, roll) : c.s;
            return core.addMen(core.ctxOf(data, s1), uid, n, names);
          }, text);
        }}
      />
      <CaptiveSheet
        dialogRef={captiveRef}
        close={closeCaptive}
        who={captiveOf}
        onEnd={(fate, text) => {
          if (captiveOf) {
            const uid = captiveOf.uid;
            ed.edit((c) => core.releaseCaptive(c, uid, fate), text, { gold: 'keep' });
          }
        }}
      />
      <InjuriesSheet
        dialogRef={injuriesRef}
        close={closeInjuries}
        name={injuriesView?.name ?? ''}
        injuries={injuriesView?.injuries.map((f) => f.label) ?? []}
        miss={injuriesView?.missGames ?? 0}
        onRemove={(i, text) => {
          if (injuriesOf != null) ed.edit((c) => core.removeInjury(c, injuriesOf, i), text);
        }}
        onMiss={(dl) => {
          if (injuriesOf != null) ed.edit((c) => core.adjustMiss(c, injuriesOf, dl));
        }}
      />
      <EquipmentSheet
        dialogRef={eqRef}
        close={closeEq}
        view={eqView}
        act={{
          qty: (key, q, name) =>
            ed.edit((c) => core.setListQty(c, eqOf!, key, q), undefined, {
              book: `${eqView?.name ?? ''}: ${name} ×${q} (his list)`,
            }),
          addRare: (de) => ed.edit((c) => core.addRare(c, eqOf!, de)),
          rareQty: (de, q) => ed.edit((c) => core.setRareQty(c, eqOf!, de, q)),
          upgrade: (de, weapon, on) => ed.edit((c) => core.setUpgradeOn(c, eqOf!, de, weapon, on)),
          paid: (de, gc, slot) => ed.edit((c) => core.setRarePaid(c, eqOf!, de, gc, slot), `Paid set to ${gc} gc.`),
          listPaid: (key, index, gc) =>
            ed.edit((c) => core.setListPaid(c, eqOf!, key, index, gc), `Paid set to ${gc} gc.`),
          sellStart: (piece) => ed.edit((c) => core.sellStartGear(c, eqOf!, piece).state, `Sold ${piece}.`),
          addBeast: (id) =>
            ed.edit((c) => core.addBeast(c, id), `${core.unitDef(ctx, id)?.name ?? 'The beast'} taken on.`),
          dropBeast: (id) =>
            ed.edit((c) => core.dropBeast(c, id), `${core.unitDef(ctx, id)?.name ?? 'The beast'} let go.`),
          mutation: (key, n, name) =>
            ed.edit((c) => core.setMutationCount(c, eqOf!, key, n), undefined, {
              book: `${eqView?.name ?? ''}: ${name} ×${n}`,
            }),
        }}
      />
      <RecruitSheet
        dialogRef={recruitRef}
        close={closeRecruit}
        v={v}
        onRecruit={(u, gift) =>
          ed.edit(
            (c) => {
              const next = core.recruitUnit(c, u.id);
              const added = next.models.find((m) => !c.s.models.some((o) => o.uid === m.uid));
              if (!added) return next;
              setRecruit((p) => ({ key: String(added.uid), n: (p?.n ?? 0) + 1 }));
              return gift ? core.setMutationCount(core.ctxOf(data, next), added.uid, gift.key, 1) : next;
            },
            gift
              ? `Recruited ${u.name} with ${gift.name} (${u.cost + gift.price} gc).`
              : `Recruited ${u.name} (${u.cost} gc).`,
          )
        }
      />
      {ed.notice && <UndoToast key={ed.notice.id} text={ed.notice.text} onUndo={ed.undo} onDone={ed.dismiss} />}
      {!ed.notice && shareNotice}
    </section>
  );
}

export function Roster() {
  const { id = '' } = useParams();
  const rec = useWarbandRecord(id);
  if (rec === undefined) return null;
  if (rec === null || rec.removedAt) {
    return (
      <section className={ui.page}>
        <h1>Not on this device</h1>
        <p className={ui.muted}>This warband is not stored here (any more).</p>
        <p>
          <Link to="/warbands" className={ui.buttonQuiet}>
            All warbands
          </Link>
        </p>
      </section>
    );
  }
  return (
    <Suspense fallback={<p className={ui.muted}>Loading the rules…</p>}>
      <RosterBody rec={rec} />
    </Suspense>
  );
}
