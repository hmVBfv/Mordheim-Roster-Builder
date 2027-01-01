# Glossar

Deutsch (Chat, Konzept) ↔ Englisch (Oberfläche) ↔ Code. Wer einen neuen
Begriff einführt, trägt ihn hier ein.

## Rollen und Organisation

| Deutsch | Englisch (UI) | Code |
| --- | --- | --- |
| Admin | Admin | `users.is_admin` |
| Kampagnenleiter, Leiter | Campaign leader | `role: 'leader'` |
| Spieler | Player | `role: 'player'` |
| Zuschauer | Viewer | `role: 'viewer'` |
| Einladung | Invite | `invites`, `kind: 'register'` |
| Reset-Link | Reset link | `invites`, `kind: 'reset'` |
| Sitzung, Gerät | Session, device | `sessions` |
| Zweiter Faktor, Authenticator | Authenticator (TOTP) | `totp_*` |
| Wiederherstellungscode | Recovery code | `totp_recovery`, `newRecoveryCodes()` |
| Anmeldung, Code steht aus | Sign in; code needed | `sessions.stage` (`totp` · `full`), `Actor.pending` |
| Bremse | (429 „Too many attempts“) | `brakeWait()`, `login_attempts` |
| Anmelde-Log | Sign-ins | `login_attempts`, `GET /admin/logins` |
| Audit-Log | Audit log | `audit_log`, `GET /admin/audit` |

## Warbands

| Deutsch | Englisch (UI) | Code |
| --- | --- | --- |
| Warband | Warband | `warbands` |
| Version | Version | `warband_versions`, `rev` |
| Version speichern | Save a version | `saveVersion`, `POST /warbands/:id/versions` |
| ältere Version zurückholen | Bring back (make it the newest) | `restoreVersion`, `source: 'restore'` |
| Kopie (Blaupause) | Make a copy | `makeCopy`, `origin: 'copy'`, `copiedFrom` |
| Kampagne anlegen | Start a campaign | `POST /campaigns`, `createCampaign` |
| Mitglied, Leiter, Spieler, Zuschauer | Member; Leader, Player, Viewer | `members.role` (`leader` · `player` · `viewer`) |
| Warband eintragen | Enter a warband (Enter a copy) | `POST /campaigns/:id/enrolments`, `enrolments`, `enterWarband` |
| neue Warband für die Kampagne | New warband for this campaign | `/warbands/new?campaign=<id>`: frei unter Warbands, die Kopie sofort eingetragen |
| wartet auf einen Leiter | Waiting for a leader | `enrolments.status = 'pending'` |
| bestätigen / ablehnen | Confirm / Decline | `confirmEnrolment`, `declineEnrolment` |
| Kampagne verlassen | Leave the campaign… | `DELETE …/enrolments/:eid`, `withdrawEnrolment`, `status = 'left'` |
| Verwaltung | Manage | `/campaign/:id/manage`, `campaign.manage` |
| Kampagne löschen | Delete the campaign | `DELETE /campaigns/:id`, `campaigns.deleted_at` (Grabstein), `campaign.delete`; zurück nur mit `roster-cli campaign restore` |
| Archiv (der eigenen Kampagnenliste) | Archive · Archived · Back to the list | `PUT /campaigns/:id/archive`, `members.archived_at`, `CampaignSummary.archived` |
| Gründung (Runde 0) | Setup | `campaigns.round = 0`, `roundName` |
| Schlacht anlegen | New battle → Start the game night | `POST /campaigns/:id/battles`, `NewBattleSheet` |
| Spielabend | Game night | `/campaign/:id/battles/:bid`, `Battle.tsx` |
| Schlachtprotokoll | Protocol | `protocol_entries` |
| Verlust (aus dem Gefecht) | Casualty, “Out of action” | `kind: 'casualty'` |
| Art des Verlusts | How: In close combat, Shot, By a spell, Fell, On the charge, Critical hit | `payload.how`: `melee`, `shot`, `spell`, `fall`, `charge`, `crit` (`CASUALTY_HOW`, `HOW_NAMES`) |
| Ereignis | Event | `kind: 'event'` |
| Szenario einer Schlacht (nur der Name) | Scenario (optional); – not set –, Your own scenario… | `battles.scenario_name`, `scenarioName`, `RULEBOOK_SCENARIOS`; eines der Kampagne: `battles.scenario_id` |
| Angreifer · Verteidiger | Attacker (optional); “A attacked, B defended.” | `battles.attacker_id`, `attackerId`, `scenarioLine()` |
| Zug des Rückzugs | “X routed in turn N”, Noted in the log | `payload.routOf` (Ereignis), `routEntry()`, `FactsWarband.routTurn` |
| Hinweis auf den Rout-Test | “3 of 9 out of action”, Rout test due at the start of your turn | `routCount()`, `app/src/battle/rout.ts` |
| Material für das Kapitel | Material for the chapter | `Material.tsx`, `useRecords()` |
| Nachtragen (nach dem Schließen) | Turn: 1 … N, After the battle | `TurnField`, `notes.turn` leer |
| Ergebnis | Outcome: Victory, Defeat, Draw, Routed | `battle_participants.outcome` |
| Korrekturvorschlag | Suggest a correction; Take over / Reject | `proposals` |
| Postausgang (auf dem Gerät) | “on this phone”, “N waiting” | `db.outbox`, `flushOutbox` |
| Notiz; Arten: Notiz, Szene, Zitat, Würfelmoment, offener Faden | Note; Note, Scene, Quote, Dice moment, Open thread | `notes.kind`: `general`, `scene`, `quote`, `dice`, `hook` |
| Moment (Notiz, ausgewählt statt getippt) | + Moment / Add a moment; Heroic deed, Held the line, Duel, Fled, Spell, Loot, Critical hit, Great shot, Lucky escape, Blunder, Table laugh | `notes.tag`: `deed`, `stand`, `duel`, `fled`, `spell`, `loot`, `crit`, `shot`, `escape`, `blunder`, `laugh` (`NOTE_TAGS`, `TAG_NAMES`, `MomentSheet`) |
| Debrief nach der Schlacht (vier Antworten, je eine Notiz) | Debrief; Warrior of the battle, The moment to remember, Mood in camp, What they want next; Skip | `notes.tag`: `mvp`, `memory`, `mood`, `wish` (`DEBRIEF_TAGS`, `app/src/debrief/`, `openDebriefs`) |
| Warband, für die eine Notiz spricht | – | `notes.warband_id`, `warbandId` |
| Wer darf es lesen: alle · versiegelt · nur Leiter | Who can read this? Everyone · Sealed until battle N is closed · Leaders only | `notes.visibility`: `public`, `sealed`, `leader` |
| Sprecher (eines Zitats) | Who says it? | erste Erwähnung (`mentions[0]`) |
| Krieger nennen | Who is in it? / Name a warrior… | `notes.mentions` |
| Teilen (eine Kopie an andere) | Share… | `ShareSheet`, `warband_shares`, `POST /shares` |
| Kopie schicken | Send a copy | `sendCopy`, `to_user` |
| Teilen-Code | Share code | `makeCode`, `code_hash`, `POST /shares/peek`, `POST /shares/redeem` |
| Teilen-Code eingeben | Enter a share code | `CodeSheet`, `redeemCode` |
| Kopie annehmen / ablehnen | Take it / Decline | `acceptShare`, `declineShare` |
| Teilen zurücknehmen | Take back | `revokeShare`, `DELETE /shares/:id` |
| An Kampagnenserver senden | Send to campaign server | `app/src/share/link.ts`, Route `/import` |
| aktuelle Version | Latest version | `head_rev` |
| Entwurf (Autosave) | Draft | `warband_autosaves`, `PUT /warbands/:id/autosave` |
| freie Warband, Blaupause | Free warband; copy | ohne Kampagne; Kopie: `source: 'copy'`, `copied_from` |
| Abgleich, wartet | Sync; n waiting | `app/src/sync/`, `syncOnce`, `countPending` |
| Konflikt (anderswo auch geändert) | Changed on another device as well; Check | `StoredWarband.conflict` (`draft` · `behind` · `removed`) |
| nur auf diesem Gerät | Only on this device; Keep in my account | `StoredWarband.ownerId` leer, `keepInAccount` |
| Autosave-Platz | Autosave | `warband_autosaves` |
| markierter Stand | Tagged state | `tags` |
| Start | Start | `kind: 'start'` |
| nach Schlacht X | After battle X | `kind: 'after_battle'` |
| ausgesetzt | Sat out | `kind: 'sat_out'` |
| Änderung | Change | `changes` |
| Vergleich | Diff | `core/changes` |
| Abgleich | Reconciliation | `event_ref`, `unexplained` |
| Anlass | Cause | `event_ref` |
| ohne Anlass | Unexplained (no recorded cause) | `unexplained` |
| Beleg | Evidence | `evt:<id>`, `cas:<id>` |
| Ereignis | Event | `events` |
| Änderungsschlüssel | Change key | `change_key` |
| Kanon | Canon | `canon`, `profile.name_de/_en`, `setCanon` |
| Profil (eines Kriegers) | Profile | `models[].profile`, `hired[].profile`, `dp[].profile`, `setProfile` |
| Söldner, Hired Sword | Hired Sword | `hired`, `HIREDSWORDS` |
| Dramatis Personae (benannte Figur) | Dramatis Personae | `dp`, `DRAMATIS` |
| Anheuern | Hire | `core` `hire`, `hireProblem`, `hireChoices`; Bildschirm `/warbands/:id/hire` |
| Anheuergebühr / Unterhalt | Hire fee / Upkeep | `hsHireCost`, `hsUpkeepFor` |
| Wanderer (bleibt eine Schlacht) | Wanderer | `wanderer` |
| Lebenslauf | Service record | abgeleitet: `lifeOf` in `core/narrative/life.ts`; Bildschirm `/warbands/:id/story?who=<uid>` |
| Formatnummer | Format version | `format` |
| Gründung (bis zur ersten Schlacht) | Founding | `warbandHasFought()` ist falsch |
| Gründungspreis | Founding price | Listenzeile `[name, preis, {start: true}]`, `startOnlyRow()`, `UPGRADES[…].start` |
| Trading Post | Trading Post | `/warbands/:id/trade`, `rareEligibleItems()`, `CATALOG` |
| Ausrüstung aus der Liste (bis zur ersten Schlacht) | Equipment & rare items | `EquipmentSheet`, `setEqQty()`, `addRare()` |
| nur für Helden (Listenzeile) | Heroes only | `{heroes: true}` |
| einer Warband vorbehalten (Katalog) | – | `CATALOG[…].only`, `catalogAllowed()` |
| Herkunft eines Gegenstands (Kampagne, Grad, Quelle) | „Released with“, „Warband grade“ (Auswahl in der Suche) | `CATALOG[…].settings` (`core` = die Preistabelle des Regelbuchs, `empire-in-flames`, `border-town-burning`, `khemri`, `lustria` = die Preistabelle dieser Kampagne führt ihn, `warband:<Seite>` = Liste einer Warband), `.grade`, `.source`; `sourceKeys`, `sourceOptions`, `filterRare` |
| Kampagnen-Setting (Gebiet, in dem eine Kampagne spielt) | Settings: Core rules, Border Town Burning, Empire in Flames, Khemri, Lustria, Albion, The Nemesis Crown, The Procession of Morr | `data/settings.json` (`SETTINGS`, `SettingDef`), `itemSources`, `itemInSettings`, `catalogIn`, `settingName` |
| Vanilla Mordheim (nur Regelbuch, Option einer Kampagne, standardmäßig aus) | Vanilla Mordheim | `data/settings.json` (`VANILLA`), `CATALOG[…].vanilla`, `itemIsVanilla`, `catalogVanilla`, `catalogForCampaign`, `isVanillaSkillList` |
| unter anderem Namen dieselbe Ware (Liste ↔ Preistabelle) | – | `CATALOG[…].alias`, `tradeKind()` |
| nur für eine Variante (Stadt, Stamm) | – | `{sub: ['midd']}` |
| gesperrter Skill einer Warband | – | `WARBANDS[…].noSkills` |
| Post-Battle-Hilfe | Post-battle | `postBattleHelp()`, `data/postbattle.json` |
| umbenannter Gegenstand | – | `RENAMED` in `data/equipment.json` |
| Kassenbuch (V7) | Ledger | `s.ledger`, `ledgerBalance()`, `settle()`, `keepGold()`, `bookGold()` |
| Suchwurf nach Seltenem | Search (rare) | `searchOdds()`, `searchBlock()`, `recordSearch()` |
| Veteranenwurf (Männer mit Erfahrung anwerben) | Veterans roll | `setVeteransRoll()`, `veteransOf()`, `postbattle[round].veterans`, `henchRecruitSurcharge()`, `m.xpPaid` |
| Mutationen, Segnungen des Nurgle | Mutations · Blessings of Nurgle | `MutationSheet`, `mutationView()`, `toggleMutation()`, `mutCost()` |
| Benannte Regel: Krankheit (Nurgle’s Rot), gerufene Kreatur (Horror); an jeder Nennung antippbar | Disease, Creature | `data.AFFLICTIONS`, `BeastDef.namedAs`, `splitByNamedRule()`, `RuleWords`, `withNamedRules()` |
| Mal des Chaos (Marauder) | Mark of Chaos | `MarkSheet`, `markView()`, `setMark()`, `setCaster()` (Häuptling nimmt das Mal) |
| Rekrut (vor seiner ersten Schlacht) | recruit | `m.joined`, `recruitUnit()`, `isNewRecruit()`, `warriorHasFought()`, `setListQty()` |
| Mehr Männer für eine Gruppe | More men · + Man | `MoreMenSheet`, `addMen()`, `moreMenMax()` |
| Handel gesperrt (ab der ersten Schlacht) | – | `tradeLocked()` |
| Kaufen (Trading Post) | Buy | `buyItem()`, `commonPrice()` |
| Verkaufen | Sell | `sellItem()`, `sellPrice()` |
| Geben, Umverteilen (V4) | Give | `giveItem()`, `canReceive()` |
| Lager (Truhe) | Stash | `s.stash.items[]` (`key`, `rare`, `paid`) |
| Mann (einer Henchmen-Gruppe) | Man | `m.names[]`, `memberName()` |
| einen Mann entlassen | Dismiss him | `dismissMember()` |
| Mann nachrekrutieren | + Man | `setQty()`, `henchRecruitCost()` |
| Namensvorschlag (nach dem Volk des Kriegers) | Suggest | `suggestName()`, `NAME_LISTS`, `modelNameRace()`, `hireNameRace()` in `core/src/narrative/names.ts` |
| Planner | Planner | `planner` (Spielstand), `isPlanner`, `expNeeded`, `plannerValue` |
| NPC-Warband (versteckt) | NPC warbands · only leaders see these | `npc_warbands`, `npcwarband.read/write`, `plannerFigures`, `GET/PUT/DELETE /campaigns/:id/npc-warbands` |
| Catch-up (später Einstieg) | Planners, to join late · Enter as a latecomer | `catchUpPlan`, `applyCatchUp`, `GET /campaigns/:id/catchup`, `campaign.catchUp` |
| Warband anlegen | New warband · Start the warband | `createWarband()`, `/warbands/new` |
| Anwerben | Recruit | `addUnit()`, `recruitStatus()`, Sheet `RecruitSheet` |
| aus dem Roster nehmen | Remove from the roster | `removeUnit()` |
| Anführer bestimmen | Lead the warband | `setLeader()`, `canBeLeader()` |
| Hinweis mit Rückgängig | Undo (notice) | `UndoToast`, `useEditor().notice` |
| Beförderung | The lad's got talent · Promoted | `promoteHench()`, `m.promoted`, `m.promoCats` |
| Aufstieg (Wurf nach der Tabelle) | Advance | `AdvanceSheet`, `HERO_TABLE`, `HENCH_TABLE`, `addAdvance()`, `addSkillFromList()` |
| Aufstiege korrigieren | Advances taken – correct | `TakenSheet`, `removeAdvance()`, `removeSkill()` |
| Schwere Verletzung (Wurf nach der Tabelle) | Injury · Serious injury | `InjurySheet`, `injure()`, `HeroRoll`, `HERO_CODES` |
| Folgeentscheidung (Nachwurf, Wahl) | follow-up (D6, D3, fate, fight) | `HeroRoll.d6`, `.games`, `.captured`, `.pit`, `.more` |
| Endgültig außer Gefecht | Out of action for good | `injure()` mit `11-15` |
| Verletzungen korrigieren | Injuries – correct | `InjuriesSheet`, `removeInjury()`, `adjustMiss()` |
| Gefangener, Gefangenschaft | Captive · Captivity | `m.captive`, `CaptiveSheet`, `releaseCaptive()` |
| Dauerhafter Effekt (Nurgles Rot, Drogen-Nebenwirkung, Fluch) | Lasting effect | `m.effects`, `LastingEffect`, `LASTING_EFFECTS`, `addEffect()` |
| Dauer (eines Effekts, in Schlachten) | Lasts | `lasts`, `effectBattlesLeft()` |
| Merkmale eines Effekts | Special rules | `traits` (`EffectTrait`) |
| abgelaufener Effekt | Ended · „… is over“ | Chronik `effect-end`, `finds[].source` `effect-end:<id>` |
| immun gegen einen Effekt (Untote, Dämonen, Besessene) | immune | `LastingEffectDef.immune`, `CREATURES` |
| Effekt aus optionalen Regeln | From optional rules | `LastingEffectDef.optional` |
| erneut würfeln (ohne Kampagne beliebig oft) | Roll again | `EffectView.again`, Parameter `free` |
| Dosis verbraucht | The dose is used up | `postbattle[].effects[].dose`, `useDose`, `keepDose` |
| dauerhafter Vorteil der Warband oder eines Helden | Standing advantage | `campaign.perks`, `AdvantageView` (`app/src/roster/advantages.ts`) |
| Wert der Warband (Krieger und Ausrüstung, ohne Gold und Erfahrung) | Worth | `worth`, `WORTH_TIP` |
| Aussetzer (verpasste Schlachten) | Misses next battle · sits it out | `miss`, `missFrom`, `satOut`, `satOutBattle()` |
| Aussetzer erkundet bzw. sucht (Hausregeln) | Hero who sat out | `satOutExplores`, `satOutNoSearch`, `satOutGames` |
| Gefangener / Fänger (zwischen zwei Spielern) | Captive · captors | `models[].captive`, `captors` |
| Abmachung über einen Gefangenen (Lösegeld, Tausch, Verkauf, Zombie, Opfer) | ransom, exchange, sale, Zombie, sacrifice | `CaptiveDealing`, `captive_deals` |
| Vor der nächsten Schlacht (Würfe) | Before the next battle | `BeforeBattle`, `core` `campaign/before.ts` |
| Runen (der Dwarf Rangers) | Runes | `core` `campaign/runes.ts` |
| Fluch auf der ganzen Warband | Warband effect | `state.effects`, `WarbandEffects` |
| Wurf für einen Effekt oder eine Droge | Roll for … · Settle it | `effectTestsDue()`, `resolveEffectRoll()`, `EffectRollSheet` |

## Kampagne und Schlacht

| Deutsch | Englisch (UI) | Code |
| --- | --- | --- |
| Kampagne | Campaign | `campaigns` |
| Einschreibung | Enrolment | `enrolments` |
| Runde | Round | `round` |
| Schlacht | Battle | `battles` |
| Schlachtprotokoll | Battle log | `protocol_entries` |
| Fakten der Schlacht (aus den Aufzeichnungen abgeleitet) | At a glance | `battleFacts()`, `FactsInput`, `useRecords()`, `AtAGlance.tsx` |
| Verlust (Out of Action) | Casualty | `kind: 'casualty'` |
| Korrekturvorschlag | Correction proposal | `proposals` |
| Spielzug | Turn | `turn` |
| Spielabend-Modus | Game night | `/game-night` |
| Post-Battle-Sequenz | Post-battle sequence (After the battle) | `core/campaign`, `PB_STEPS` |
| Ablauf einer Schlacht (vorher, während, nachher; wen ein Schritt betrifft) | Sequence of play (Who is affected) | App: `app/src/rules/sequence.ts`, `Sequence.tsx`, `/rules/sequence`; Schritte `A1`–`C10`, Fälle `W1`–`W6` |
| Übersprungener Schritt (des Nachspiels) | Skipped (Not finished, Still open) | `openSteps()`, `stepStateOf()` |
| Fund (eines Nachspiel-Schritts) | Find | `Find`, `campaign.postbattle[round].finds` |
| Herkunft (von Gold, Funden) | Source | `source` an `Find`, `LedgerEntry`, `StashItem` |
| Wurf (eingetragen oder in der App) | Roll (entered / in the app) | `Rolled`, `by: 'entered' \| 'app'` |
| Sold (Hired Sword, Dramatis Persona) | Upkeep | `upkeep`, `hsUpkeepFor` |
| Pflichten der Warband | Warband duties | `PB_DUTIES`, `dutiesDue`, `postbattle[round].duties`, `Model.countsTwo` |
| Schlacht schließen | Close the battle | `POST …/battles/:bid/close`, `closeBattle()` |
| Nachbereitung (einer Warband) | Aftermath (Your aftermath) | `/warbands/:id/aftermath/:bid`, `app/src/aftermath/` |
| Schlacht übernehmen (Nachbereitung beginnen) | Start the aftermath | `takeOverBattle()`, `campaign.battles[].serverId` |
| Erfahrung der Schlacht | The battle’s experience (Grant …) | `awardBattleXp()`, `campaign.battles[].xpAwarded` |
| Markieren „Nach Schlacht N“ | Mark after battle N | `POST …/battles/:bid/marks`, Tag `after_battle` |
| Version für die Schlacht bestätigen | Confirm for the battle | `POST …/battles/:bid/confirm`, `battle_participants.before_*` |
| Vorher/Nachher einer Schlacht | Before and after | App: `BeforeAfter` in `battle/Versions.tsx`; `beforeTotals` und `marks[…].totals` |
| Was sich geändert hat | What changed | `diffWarbands()`, `reconcile()`, Tabelle `changes` |
| ohne Anlass | no cause found (without a cause) | `unexplained` |
| ausgesetzt (Runde) | Sat out battle N | Tag `sat_out` |
| Runde weiterschalten | Move on to After battle N | `POST /campaigns/:id/rounds/advance` |
| Offen für dich | Open for you | `openItems()` (`app/src/open/items.ts`) in der Übersicht der Kampagne: Frage, Nachbereitung, Debrief, Zwischenspiel |
| Hausregeln | House rules | `house_rules`, `S.house` |
| Zeitleiste | Timeline | `/campaign/:id/timeline`, `app/src/timeline/` |
| Abschnitt (der Zeitleiste) | before · course · aftermath · Interlude N · Before the campaign | Segment `pre`, `b<id>:before|battle|after`, `i<n>` |
| Baustein | block | Notiz, Bild, Protokolleintrag (`item_type`) |
| Verschieben | Move up · Move down · Move to… | `PUT …/timeline/:type/:itemId`, `between()` |
| Bild (Screenshot, Foto) | Picture · New picture · + Picture | `attachments`, `app/src/pictures/` |
| verkleinert auf dem Gerät | made smaller on the phone (only the pixels leave it) | `shrink()` |
| Hausregeln der Kampagne | (Campaign) house rules · Set the house rules | `campaigns.house_rules`, `/campaign/:id/house-rules` |
| Vorgeschichte (Schlachten vor der App) | Before the app · A battle before the app | `battles.taken_over`, `PUT …/history/:bid`, `historyOf()` |
| Vorgeschichte als Text (Backstory) | Backstory · Bring in the backstory | `backstory` (Tabelle), `GET/PUT …/backstory`, `splitBackstory()` |
| Plan der Leiter je Schlacht (roter Faden) | Plans · Plan a battle · The red thread · Your plan for this battle · The leaders’ plan | `battle_plans`, `GET …/plans`, `PUT …/plans/:round`, `PackInput.plan` |
| Gegner, Gegnergruppe, Gegnerprofil | Opponents · New group · Copy a model from the game · Write your own · Our own skills | `opponent_groups`, `opponent_skills`, `OpponentProfile`, `opponentTemplates()`, `warriorTemplates()`, `ttsOpponentText()` |
| Bestiarium (Tiere als Gegnervorlagen) | Bestiary | `data/bestiary.json` (`BESTIARY`) |
| Schlachtnummer wählen | Battle number | `POST …/battles` mit `round`, `comeToRound()` |
| Stufe der Kampagne übernehmen | Take the campaign’s stage | `takeStage()`, `stageBehind()` (app) |
| eingetreten nach Schlacht N | Entered after battle N | Tag `start` mit `round` > 0 |
| eigene Datei weicht ab | its own house rules differ · own file differs | `houseDiffers`, `houseDifferences()` |
| Regeln der Kampagne übernehmen | Take the campaign’s rules | `adoptHouse()` (app) |
| Bezirke (einer Warband) | Districts · None / Foothold / Control | `/warbands/:id/districts`, `setDistrict()`; in einer Kampagne kommt der Stand von der Karte (`followMap`) |
| Karte (der Kampagne) | The map · Districts held | Reiter `campaign/map/` (`CityMap`), Server `map.ts` `mapOf`; Kontrolle = einziger Stützpunkt |
| Halter eines Bezirks | Held by | `holders()`, `DistrictHolder` (`core` `campaign/mapRules.ts`) |
| Kontrolle | Control | `control()` |
| erkundet (ein Bezirk) | Explored by | `explored()` |
| Reichweite | Reach | `reach()` |
| Reichweiten-Regel (Wege-Regel) | Reach rule · Reach rule of the map | Hausregel der Kampagne `mapReach` |
| Vorteile der Viertel | District benefits | Hausregel `districtBenefits` |
| Schlachtfeld (erlaubte Bezirke) | – | `battlefields()` |
| Entscheidung der Leitung außerhalb der Wege-Regel | Outside the reach rule (leaders’ call) | `outsideReach` |
| Tor-Gebühr | Gate fee | `gateFee`, `fees()` |
| Brückenzoll | Toll | `toll`, `fees().tollTo` |
| reicher Bezirk (Splitter für den Sieger) | Abundance of Wyrdstone | `winShards` |
| Weg (zwischen zwei Bezirken) | Path | `DISTRICT_LINKS`, `DistrictLink` |
| Lage eines Bezirks | – | `coords` |
| Stadttor | Gate | `gate` |
| Bezirksblatt | – | `DistrictSheet` |
| Korrektur der Karte | Correct the map · Suggest a correction | `district_corrections`, `map.correct`, `map.suggest`, `MapCorrection` |
| übernommener Stützpunkt | carried over | `CARRIED_OVER` |
| Stand je Warband (Reiter Battles) | Standing | `campaign/battles/Standing.tsx` |
| Wer gegen wen | Who met whom | `meetings`, `Meetings.tsx` |
| ausgeschaltete Gegner | Foes taken out | `casualties.inflicted` |
| Paarungsvorschläge | Suggested battles | `suggestPairings()` (`core` `campaign/pairings.ts`) |
| Freilos | sits out | `bye` |
| Nachfolge bei Gleichstand | Who takes command? | `leaderTie`, `LeaderChoice` |
| seit der Markierung geändert | Changed since the mark | `MarkNote` |
| zwischen den Schlachten (Änderungsliste) | Between the battles | `payload.between` |
| verpasstes Spiel (Änderungsliste) | Misses the next game | Art `misses` |
| Vorteil (Änderungsliste) | Advantage | Art `perk` |
| Gefangennahme (Änderungsliste) | Captured | Art `captive` |
| Anzeigename | Name shown to the others | `users.display_name`, `displayName`, `POST /account/display-name` |
| Anmeldename | Username | `users.username` |
| Stilvorgaben | Style guide | `campaign_docs`, `kind: 'style'` |

## Erzählung

| Deutsch | Englisch (UI) | Code |
| --- | --- | --- |
| Notiz | Note | `notes` |
| Szene | Scene | `kind: 'scene'` |
| Zitat | Quote | `kind: 'quote'` |
| Würfelmoment | Dice moment | `kind: 'dice'` |
| offener Faden | Hook | `kind: 'hook'` |
| versiegelt | Sealed | `visibility: 'sealed'`, `sealed_until_battle` |
| Sichtbarkeit | Visibility | `visibility` |
| Prolog | Prologue | `story.prologue`, `setPrologue` |
| Zwischenspiel | Interlude | `story.interludes`, `setInterlude`, Segment `i<n>` |
| Erklärung (einer Änderung) | Explanation (UI: „Say what happened“) | `story.explain`, `setExplanation` |
| fehlende Erklärung | Missing explanation | `missingExplanations`, `STORY_KINDS` |
| Frage an Spieler | Question | `questions` |
| Zeitleiste | Timeline | `timeline_positions` |
| Abschnitt | Segment | `segment` |
| Erzählzeit | Story order | `pos` |
| Erfassungszeit | Recorded at | `created_at` |
| Briefing (erster Teil des KI-Pakets) | Briefing | `core/narrative` |
| KI-Paket (Prompt für den Schreibenden; Zeitleiste, nur Leiter) | AI pack | `buildPack` in `core/narrative/pack.ts`, `PACK_FORMAT` |
| Art des Pakets (eine Schlacht, der Prolog, die Kampagne bisher) | What for: A battle · The prologue · The campaign so far | `PackKind` (`battle`, `prologue`, `campaign`), `PARTS_OF` |
| Teil des Pakets | Part | `PACK_PARTS` (`aftermath`, `lives`, `canon`, `world`, `notes`, `plan`, `background`, `story`, `style`) |
| Offene Fäden (im Paket der Kampagne) | Open threads | öffentliche Notizen der Art `hook`, `CampaignPackInput.threads` |
| KI-Paket als Daten | Download .json | `buildPackJson`, `packJsonSchema` in `core/narrative/packJson.ts` |
| Erzählmaterial einer Warband (Story-Seite, ihr Spieler) | Story material (.md) | `storyMaterial` in `core/narrative/material.ts`, `app/src/story/material.ts` |
| Besetzung einer Schlacht (im Paket) | The warbands | `castOf`, `CastRow` in `core/narrative/cast.ts`, `PackWarband.cast` |
| Was aus einem Ausfall wurde (im Paket) | Casualties and what became of them | `casualtyOutcomes`, `PackCasualty.outcome` |
| Enthüllungsregel (im Paket) | Rule | `PackBackground.rule`: `hidden` · `hint` · `revealed` |
| Lücke im Material | Gap | `Gathered.warnings`, Liste „Gaps in the material“ |
| Kanon-Export (Namen für den Chronik-Linter; Manage, nur Leiter) | Canon for the linter · Download the canon (.txt) | `canonText` in `core/narrative/canon.ts`, `CANON_FORMAT` |
| Kapitelentwurf | Chapter draft (Abschnitt „Drafts ⚑ Leaders only“) | `chapter_drafts`, `app/src/drafts/` |
| Kapitel einbringen (als Entwurf) | Bring in a chapter · Save the draft | `PUT …/chapter-drafts/:did` |
| Entwurf freigeben | Publish · Publish anyway (bei Funden der Prüfung) | `POST …/chapter-drafts/:did/publish` |
| Prüfung auf verborgene Begriffe | Check before it is published · „Words of the hidden background“ | `checkLeaks`, `ruleAtRound` in `core/narrative/leaks.ts` |
| Chronik (Reiter der Kampagne: die ganze Geschichte) | Chronicle | `chapters` |
| Kapitel importieren | Import chapters… (veröffentlichte, 4a5) · Import a chapter (Entwurf, 4b) | `PUT …/chapters/:chid`, `readChapterFile()`; Entwurf aus Text oder .md/.txt |
| veröffentlichtes Kapitel | Chapter · Read · Deutsch / English · Take the chapter out | `chapters`, `app/src/timeline/ChapterParts.tsx` |

## Verborgene Ebene und Welt

| Deutsch | Englisch (UI) | Code |
| --- | --- | --- |
| Hintergrund | Background | `background_entries` |
| Frage an Spieler | Question | Tabelle `questions`, `/campaign/:id/questions`; sehen nur Leiter und der Gefragte |
| Antworten (auf eine Frage) | Answer | `POST …/questions/:qid/answer`: erzeugt die Notiz des Gefragten |
| zurückgezogene Frage | Withdrawn | `status: 'withdrawn'`; kann wieder gestellt werden („Ask again“) |
| Handlungsstrang | Plot thread | `kind: 'thread'` |
| Figur | Figure | `kind: 'figure'` |
| GM-Notiz | GM note | `kind: 'gm_note'` |
| Enthüllungsstufe | Reveal level | `reveal: 'hidden' · 'hint' · 'revealed'` |
| Enthüllen | Reveal | Aktion, erzeugt öffentliche Notiz |
| Als Spieler ansehen | View as player | `?as=player` (Notizen, Bilder); nur Leiter, nur verengend |
| Grenze für Andeutungen | Limit for hints | `hint_limits` |
| Was die Spieler wissen | What the players know | `players_know` |
| Wahrheit | Truth | `truth` (nur Leiter) |
| Welt | World | `/campaign/:id/world`, `app/src/world/`; öffentliche Mechanik, offen für alle Mitglieder |
| Fraktion | Faction | `factions` |
| Lore-Katalog | Lore (Library tab) | `data/lore.json` |
| NPC | NPC | `npcs` (Wahrheit bleibt im Hintergrund) |
| Named (NPC) | Named | `npcs.named`: eine Person für sich, nicht Teil einer Menge; Threads im Hintergrund können sich darauf beziehen |
| Verweis (Hintergrund) | Refers to | `background_entries.refs`: `battle`, `faction`, `npc` (nur Named), `text` und die älteren `entry`/`warrior`/`note`; die Oberfläche zeigt den aktuellen Namen, die Beschriftung beim Eintragen bleibt als Rückfall |
| Werte (NPC) | Values | `npcs.profile` (JSON: `type`, `profile`, `sv`, `skills`, `equipment`, `rules`, `from`; `NpcProfile` in `core/src/campaign/npc.ts`); der Text `statlineTts` wird daraus geschrieben und ist ohne Werte der Rückfall |
| Modell kopieren | Copy from a model | Vorlagen aus `opponentTemplates` (Spiel), `warriorTemplates` (Krieger der Kampagne) und den NPCs der Welt (`npcTemplate`, Art `npc`); kopiert, nie verknüpft |
| Öffentlicher Status | Status everyone may read | `public_status` |
| Szenario | Scenario | Tabelle `scenarios`, Abschnitt im Reiter „World“; das spielbare Paket (Regeln, NPC-Werte im TTS-Format). Der Hintergrund hält Pläne und Ideen (`kind: 'scenario'`) |
| Entwurf (Szenario) | Draft | `visibility: 'leader'`: nur Leiter, nicht einmal als Zahl für andere |
| Freigeben (Szenario) | Release | `POST …/scenarios/:sid/release { battleId }`: einer Schlacht zuweisen, danach `public` und nicht zurückzunehmen |
| NPC-Werte | NPC statlines | `npc_statlines`; der freie Text, den die Spieler ganz lesen; „Copy statlines“ für den TTS-Tisch |
| NPC eines Szenarios | Scenario NPC | `scenarios.npcs` (JSON, `ScenarioNpc` in `core/src/campaign/scenarioNpc.ts`): die Werte eines NPCs (`NpcProfile`) mit `id`, eigenem Namen und `hidden`; „Add NPCs“ / „Change NPCs“ |
| Verborgener Teil | Hidden part | `hidden`: eines aus `HIDABLE` (`name`, `M`…`Ld`, `sv`, `skills`, `equipment`, `rules`); die Spieler lesen „?“, der Server ersetzt vor der Antwort ([ADR 0022](decisions/0022-hidden-npc-values-in-scenarios.md)); „All stats“ setzt alle Eigenschaften und Sv zugleich, „Hide everything“ jeden Teil |
| Spielersicht (Auge) | Players’ view | Knopf an der NPC-Karte eines Leiters (`NpcView.tsx`): zeigt die Karte mit `redactNpc`, wie die Spieler sie lesen; Standard ist die Leitersicht |
| Tooltips der Ausrüstung | Equipment tooltips | `equipmentTips` (`EquipmentTip` in `core/src/campaign/opponents.ts`): was ein Gegenstand kann, je Gegenstand; als Teil `equipmentTips` verbergbar (`HIDABLE`), verborgene `equipment` nimmt sie mit. Ausrüstung aus der Datenbank: `equipmentCatalog`, `searchEquipment` in `core/src/campaign/equipment.ts` |
| Ausrüstung hinzufügen | Add equipment | `EquipmentAdder` in `app/src/opponents/ProfileTools.tsx`: Suche über alle Gegenstände der Datenbank (Nahkampf, Fernkampf, Pulverwaffen, Rüstung, Sonstiges) oder von Hand, mit oder ohne Tooltip |
| Zeigen (verborgener Teil) | Show / reveal | ein verborgener Teil wird aufgedeckt; nach der Freigabe der einzige erlaubte Weg, protokolliert als `scenario.reveal` |
| Ruf | Reputation | `reputation_events` (Ereignis-Log; Stand = Summe) |
| Ruf eintragen | Record reputation | `PUT …/world/reputation/:rid`; wird nie geändert, nur herausgenommen („Take out“) |
| Bezirk | District | `DISTRICTS`; wer ihn hält, leitet der Server aus Schlachten und Korrekturen ab (`holders()`), keine Tabelle |
| Szenario | Scenario | `scenarios` |

**Achtung Namensgleichheit:** `notes/roter-faden.md` im Chronik-Repo ist eine
*öffentliche* Zusammenfassung der Kapitel. Der verborgene Bereich der App
heißt deshalb **Hintergrund / Background**, nicht „Roter Faden“.

## Technik und Betrieb

| Deutsch | Englisch | Code / Ort |
| --- | --- | --- |
| Kampagnenserver | Campaign app | Variante `campaign`, `server/` |
| Schnellbau | Quick Build | Variante `quickbuild`, GitHub Pages |
| Variante (der App) | Flavour | Build-Modus `campaign` / `quickbuild`, `app/src/flavour.ts` |
| Offen für dich | Open for you | Startseite, `app/src/routes/Home.tsx` → `app/src/open/HomeOpen.tsx` (alle Kampagnen, zuletzt Gesehenes ohne Verbindung) |
| Kampagnen im Spiel (Startseite) | Campaigns | Karte der Startseite, `app/src/campaign/HomeCampaigns.tsx`; die Liste kommt aus `useCampaigns` (`app/src/campaign/useCampaigns.ts`, auch für die Seitenleiste); „All campaigns“ führt zur Liste mit dem Archiv |
| Leerer Teil einer Seite | Empty (compact) | `Empty` mit `compact` (`app/src/art/Pixels.tsx`): kleines Bild neben dem Satz statt Plakat |
| Auf diesem Gerät gespeichert | Saved on this device | `app/src/app/SyncState.tsx` |
| Neue Version – neu laden | New version available · Reload | `app/src/app/UpdateBanner.tsx` |
| Gerätespeicher | Device store | Dexie-Datenbank `mordheim`, `app/src/db/db.ts` |
| Spiegel (Legacy-Tests gegen `core/`) | Mirror | `core/test/mirror/` |
| Warteschlange | Outbox | Dexie-Tabelle `outbox` |
| Synchronisation | Sync | `GET /api/v1/sync` |
| Live-Strom, Signal | Live updates (no label) | `GET /api/v1/events`, `server/src/live.ts`, `app/src/live/live.ts`, ADR 0020 |
| Epoche | Epoch | `meta.epoch`; neu bei jedem Start auf einer Snapshot-Kopie (`server/src/db.ts`) |
| Wiederherstellungstest | – | `ops/lib/roster-restore-test`, Container `roster-restore-test`, ADR 0033 |
| Herkunftsprüfung (eines Images) | – | `ops/lib/roster-verify`, `cosign verify`, ADR 0017 |
| Signiertes Image (von master) | – | `cosign sign` in `ci.yml` (Job `publish`) |
| Platz eines Kontos (seine Warbands) | “Your warbands hold 16 MB already” | `ACCOUNT_VOLUME`, `fitsAccount`, `account_full` |
| Sicherheitsprüfung | – | `docs/security-review.md`, Befunde `AUTH-…`, `AUTHZ-…`, `CLIENT-…`, `INPUT-…`, `OPS-…` |
| Markerdatei | Marker file | `/data/.roster-volume` (`server/src/volume.ts`) |
| Snapshot (der Datenbank) | Snapshot | `data/snapshots/<zeit>-<label>.sqlite`, `roster-cli backup` |
| Wiederherstellungstest | Restore test | `roster-restore-test.timer` |
| Rollback-Übung | Rollback drill | Image `:drill-broken` |
| SSD-Übung | SSD drill | ohne Markerdatei startet nichts |
| Aktion (für `can()`) | Action | `server/src/policy.ts` |
| Totmannschalter | Dead man's switch | healthchecks.io |
| Leak-Test | Leak test | CI-Matrix Rolle × Endpunkt × Sichtbarkeit |
| Schweregrad | Severity | `S1`–`S4` |
| Problemmeldung | Report a problem | Tabelle `bugs`, `app/src/bugs/` |
| Bug-Knopf (Käfer im Kopf jeder Seite) | Report a bug | `ReportProblem.tsx`, `BugIcon` |
| Spur (die letzten Schritte vor einer Meldung) | Trail | `app/src/bugs/trail.ts` |
| Technische Angaben (einer Meldung) | What goes along | `app/src/bugs/context.ts`, `bugs.context` |
| Für Claude kopieren | Copy for Claude | `reportText` in `app/src/bugs/text.ts` (Übergabe von Hand, ADR 0018) |
| Regelfehler | Rules issue | `bugs.kind: 'rules'` |
| Wunsch | Wish | `bugs.kind: 'wish'` |
| Prüf-Agent | Reviewer agent | `.claude/agents/reviewer.md` |
| Meldungsnummer | Report number (`#7`) | `bugs.number`, Commit `Fix #7` |
| Bug-Token | Bug token | `rbt_…`, Tabelle `bug_tokens`, `server/src/bug-tokens.ts`, ADR 0019 |
| Network secret (der Cloud-Umgebung) | Network secret | hängt das Token an Anfragen für den Server-Host; die Sitzung sieht es nie |
| `/bugs` | `/bugs` | `.claude/commands/bugs.md`, `npm run bugs` (`core/scripts/bugs.ts`) |
| Cloud-Sitzung | Cloud session | Claude Code im Code-Tab bzw. claude.ai/code |
| Betriebsdateien | Ops files | `ops/`, eingespielt mit `ops/install.sh` |
| Standortdatei | Site config | `~/server/roster/site.env` (nur auf dem Pi) |

## Oberfläche

| Deutsch | Englisch (UI) | Code |
| --- | --- | --- |
| Arbeitsfläche (Desktop) | Workspace | Vorschlag: `docs/mockups/desktop.html` |
| Panel | Panel | ein Bildschirm des Handys als Kachel der Arbeitsfläche |
| Ansicht (gespeicherte Anordnung) | View | `VIEWS` im Mockup; nur auf dem Gerät |
| Dock | Dock (Minimised panels) | Leiste der minimierten Panels |
| Bereich von unten | Sheet | `<dialog class="sheet">`, `app/src/ui/useSheet.ts` |
| Wappen der Warband | – | `docs/mockups/warband-art.js` (`data-art`) |
| Layout auf diesem Gerät | Layout on this device (Phone / Desktop) | von Hand gewählt, nur auf dem Gerät; die App wechselt nie von selbst |
| Regeltext-Blase | – (Antippen eines unterstrichenen Worts) | App: `TipWord` (`app/src/ui/Tip.tsx`), Texte aus `app/src/roster/tips.ts`; Mockup: `.tip`, `window.mockTips` |
| Neue Warband | New warband | App: `/warbands/new` |
| Konto (letztes Ziel der Navigation) | Account (Kampagnen-App) · Settings (Quick Build) | `/account` (Quick Build: `/settings`), `accountLabel()` in `app/src/app/nav.ts`; früher „More“ |
| Unterpunkte der Seitenleiste | – (Pfeil: Open/Close Warbands, Campaign) | `useNavChildren`, `useSideNav` in `app/src/app/navChildren.ts`; ab 900 px |
| Abschnitte einer Kampagne | Overview · Warbands · Notes · Timeline · Chronicle · World · Questions · Background ⚑ · Manage | `campaignTabs` in `app/src/campaign/tabs.ts` |
| Zeile (eines Kriegers) | Row | App: `RowView` in `app/src/roster/Board.tsx`, Daten aus `unitRow` (`view.ts`); Name, Statline, Erfahrung, Marken, Ausrüstung |
| Reiter eines Kriegers | Tabs: Overview · Gear · Skills & injuries · Story & more | App: `TabId`, `tabsFor` in `Detail.tsx`; nur in der Anordnung `stack` |
| Fenster des gewählten Kriegers | Selected warrior (Pane) | App: `aside` in `Board.tsx`, alle Abschnitte offen, ab 860 px |
| Anordnung des Rosters | Layout `stack` · `split` · `triple` | App: `useLayout` (Breite der Arbeitsfläche; 860 und 1560 px); nicht zu verwechseln mit „Layout auf diesem Gerät“ |
| Leiste der Warband | Warband actions (+ Recruit, Hire, Trade, Export) | App: `Roster.tsx`; auf dem Handy oben fest |
| Funktionen der Warband | Warband (House rules, Districts, Story, Versions, All warbands, Make a copy) | App: `Panel.tsx`; sichtbare Liste statt ⋯-Menü |
| Druckblatt | Print sheet | App: `PrintSheet` in `Print.tsx`; nur zwischen `beforeprint` und `afterprint` im Dokument |
| Offener Aufstieg (golden in der Erfahrungsleiste) | Advance due | `XpView.owed` (Erfahrung − übernommene Aufstiege) |
| Wappen der Warband (Pixelbild) | Crest | App: `Crest` in `art/Crest.tsx`, Zuordnung `art/crests.ts` |
| Pixelbild im Seitenkopf | Banner (picture) | App: `Banner` in `art/Pixels.tsx`, Szene aus `art/route.ts` |
| Große Szene im leeren Zustand | Empty scene | App: `Empty` in `art/Pixels.tsx` |
| Wisch-Geste (kurz rechts mehr, kurz links weniger, weit links weg) | Swipe gestures | `SwipeRow`, `useSwipe`, `app/src/ui/swipe/`, Gerät: `mordheim-gestures` |
| Gedrückthalten (Menü der Zeile) | Hold a row | `useLongPress`, `RowMenu` |
| Hinweis beim ersten Mal | – | `SwipeHint`, `mordheim-swipe-hint` |
| Hinweis durch Gedrückthalten | – | `ui/swipe/holdTitle.ts` |
| Griff eines Lese-Blatts | – | `data-sheet-handle`, `useSheetPull` |
| Lese-Blatt (schließt auch daneben) | – | `useSheet(…, { outside: true })` |
| Würfeltaste (ein Würfel als sechs Tasten) | the die key | `DieInput` |
| Dieses Gerät | This device | `DeviceSettings` |
| Bildschirm wach halten | Keep the screen on during a battle | `useWakeLock`, `mordheim-wake` |
| App installieren | Install the app | `startInstall()`, `useInstall()` (`app/src/app/install.ts`) |
| Wimpel (Favorit, Planner) | pennant | `pennant`, `FavouritePennant`, `PlannerPennant` |
| Reiter „Battles“ | Battles | `campaign/battles/` |
| Reiter „Map“ | Map | `campaign/map/` |
