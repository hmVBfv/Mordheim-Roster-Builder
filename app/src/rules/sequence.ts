/* The sequence of play (/rules/sequence): every step before, during and after a battle, in our own words. A way through the rules, not
   rules data: the full wording stays in the chapters and in the rulebook, and core and the old app have no use for it. Order, numbers and page
   references follow the rulebook; the FAQ and mordheimer.net fill in where it is silent. The "app" lines say what the campaign app does. */

export interface SeqLink {
  label: string;
  to: string; // '/rules?c=movement', '/rules/post-battle', https://… or '' for a page reference
}
export interface SeqSub {
  name: string; // stands out, the text follows
  text: string;
}
export interface SeqStep {
  id: string; // 'A1', 'B0', 'C4+': shown, and the anchor 'seq-A1'
  group: string; // the category inside its part; the steps of one group follow each other
  title: string;
  who: string; // whom the step applies to; shown first, as "Who: …"
  text: string;
  subs: SeqSub[]; // shown as a), b), c) …
  rules: SeqLink[];
  app?: string; // campaign flavour only
}
export interface SeqPart {
  id: 'A' | 'B' | 'C';
  title: string;
  intro: string;
  steps: SeqStep[];
}
export interface SeqCase {
  id: string; // 'W1' … 'W6', the anchor 'seq-W1'
  title: string;
  when: string;
  means: string[];
}

export const SEQUENCE_SOURCE =
  'Short forms in our own words. Order, numbers and page references follow the Mordheim rulebook; the FAQ and mordheimer.net fill in where it is silent. Checked 28.12.2026.';

export const SEQUENCE: SeqPart[] = [
  {
    id: 'A',
    title: 'Before the battle',
    intro:
      'From the choice of scenario to the first turn. The rulebook’s own sequence has three steps: scenario, old battle wounds, set-up. Lasting effects come before injuries (A3 before A5): a warrior who stays behind is tested all the same. A scenario may change the set-up (A7 to A9); where it does, the scenario wins.',
    steps: [
      {
        id: 'A1',
        group: 'Scenario',
        title: 'Choose the scenario',
        who: 'The player with the lowest warband rating, as worked out at the end of the last aftermath (C10).',
        text: 'That player rolls 2D6 on the scenario table.',
        subs: [
          {
            name: 'Two warbands',
            text: 'On a 2 or a 12 he chooses. 3 Street Fight, 4 Hidden Treasure, 5 Wyrdstone Hunt, 6 Occupy, 7 Skirmish, 8 Breakthrough, 9 Surprise Attack, 10 Chance Encounter, 11 Defend the Find.',
          },
          {
            name: 'Three or more warbands',
            text: 'Use the table of the multiplayer scenarios (Chaos on the Streets) instead.',
          },
          { name: 'By agreement', text: 'A campaign may set the scenario instead of rolling for it.' },
        ],
        rules: [
          { label: 'Rulebook p. 85', to: '' },
          { label: 'Scenarios', to: 'https://mordheimer.net/docs/campaigns/scenarios' },
        ],
        app: 'A leader sets the battle up with “New battle” and can release a scenario to it. The battle’s page then shows its rules.',
      },
      {
        id: 'A2',
        group: 'Scenario',
        title: 'Attacker and defender',
        who: 'The player who rolled for the scenario, unless the scenario names the roles.',
        text: 'If the scenario has an attacker and a defender and does not say who is which, the player who rolled for the scenario chooses his role.',
        subs: [
          {
            name: 'Named by the scenario',
            text: 'Many scenarios name the roles themselves, for example by the number of warriors. Then the scenario decides.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 85–92', to: '' },
          { label: 'Scenarios', to: 'https://mordheimer.net/docs/campaigns/scenarios' },
        ],
      },
      {
        id: 'A3',
        group: 'Warband',
        title: 'Lasting effects and addictions',
        who: 'Every warrior who carries a lasting effect or an addiction. The tests are for each of them, whether he will fight in this battle or not; Crimson Shade and Mad Cap Mushrooms are needed only by those who would fight. A warrior with games to miss or an Old Battle Wound is tested like everyone else.',
        text: 'These come first, before any injury is looked at (A5). The supplies of the addicted are checked first, then the tests are rolled. Staying behind spares a warrior none of his tests: he still takes his Toughness test for Nurgle’s Rot.',
        subs: [
          {
            name: 'Addictions',
            text: 'A warrior Addicted to Crimson Shade needs a new batch bought for this battle, or he leaves the warband. An Addict needs his Mad Cap Mushrooms, or he stays behind (A5). One who has games to miss or is left at home needs neither.',
          },
          {
            name: 'Nurgle’s Rot',
            text: 'Roll a D6 for each infected warrior. His Toughness or less passes; a 6 always fails. Failed, he loses 1 Toughness for good and dies at Toughness 0. If the die shows a 6, he also passes the Rot on to another warrior of the warband, picked at random.',
          },
          {
            name: 'Chaos Icon and Temple of Skulls frenzy',
            text: 'Roll a D6 for each. On a 1 the warrior leaves the warband for good. On a 6 the frenzy of the Temple of Skulls ends.',
          },
          {
            name: 'Other effects',
            text: 'Any other lasting effect whose entry says “before each battle” or “at the start of each game”.',
          },
          {
            name: 'What follows',
            text: 'A warrior who died or left is struck from the roster now (W5). A lost point of Toughness counts from this battle on. Everyone else goes on to A5, where an injury may still keep him out.',
          },
        ],
        rules: [{ label: 'the entry of the effect', to: '' }],
        app: 'The roster has the card “Before the next battle” (outside a campaign “Before a battle”), worked from the top: the Crimson Shade and Mad Cap Mushroom supplies of those who would fight, then Nurgle’s Rot, the Chaos Icon and the Temple of Skulls for everyone who carries them. After these the rating is settled (A4), and the card goes on to Old Battle Wounds and Tarot cards (A5) and the Dwarf Rangers’ runes (A6). The tests can also be rolled from the warrior’s card.',
      },
      {
        id: 'A4',
        group: 'Warband',
        title: 'Fix the warbands',
        who: 'Every player, for his whole warband. Warriors who will stay behind (W3) are part of it and count in the rating.',
        text: 'Each player settles the warband as it stands after A3: its warriors, their equipment and its rating. The underdog bonus after the battle is worked out from these ratings.',
        subs: [
          {
            name: 'Rating',
            text: '5 for each warrior plus his experience. A large creature counts 20 plus its experience. A Hired Sword or Dramatis Persona adds what his entry says.',
          },
          { name: 'Who stays behind', text: 'Counts in the rating all the same.' },
        ],
        rules: [
          { label: 'Rulebook p. 77', to: '' },
          { label: 'FAQ', to: 'https://mordheimer.net/docs/faqs' },
        ],
        app: 'Each player taps “Confirm my warband for battle N” on the battle’s page. A new version is made only if the warband has changed since its last one.',
      },
      {
        id: 'A5',
        group: 'Warband',
        title: 'Who cannot fight',
        who: 'Every warrior with something that can keep him out of this battle. Go through the list in order; a warrior who is out already needs no further roll.',
        text: 'Now find out who stays behind. This comes after A3 on purpose: staying behind does not spare a warrior his lasting effects. It comes after A4 because he still counts in the rating.',
        subs: [
          {
            name: 'Games to miss',
            text: 'A warrior whose injury or find says that he misses the next game, or the next D3 games, stays behind (Arm Wound, Smashed Leg, Deep Wound, the tainted water of the Well). This battle is one of those games.',
          },
          {
            name: 'Old Battle Wound',
            text: 'Roll a D6 for each warrior who has one. On a 1 he cannot fight in this battle.',
          },
          {
            name: 'Conditions before the game',
            text: 'Tarot Cards (a Leadership test; failed by 3 or more, the Hero refuses to fight), an Addict whose Mad Cap Mushrooms were not bought (A3), a Clan Skryre Rat Ogre that was not given its shard of wyrdstone.',
          },
          { name: 'Captives', text: 'A warrior held captive is not with his warband (W4).' },
          {
            name: 'What follows',
            text: 'He is not set up and takes no part. No injury, no experience, no exploration die: see W3.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 80, 85, 95', to: '' },
          { label: 'the entry of the item or skill', to: '' },
        ],
        app: 'On his card a warrior is set to take part, to miss the next battles or to stay out until he is switched back. A unit that needs another, such as the Beasthounds of a Beastmaster, stays behind with it. The casualty list marks who sits out and lists them last.',
      },
      {
        id: 'A6',
        group: 'Warband',
        title: 'Prepare',
        who: 'The warriors who take part (W1). A warrior who stays behind takes nothing and prepares nothing.',
        text: 'Everything that says “before the battle” or “at the start of the battle” and is not a lasting effect happens now, before the first model is placed. Each player says aloud what he uses.',
        subs: [
          {
            name: 'Drinks and drugs',
            text: 'Mad Cap Mushrooms, Crimson Shade, Mandrake Root, Elf Wine, Bugman’s Ale, Vodka, Tears of Shallaya, Hard Tack. Poisons such as Black Lotus and Dark Venom go onto a weapon for this battle.',
          },
          {
            name: 'Spells and runes',
            text: 'Spells that must be cast before the game are cast now (Tchar’s Blessing, Foresight, Children of the Horned Rat, Servants Eternal). Runes are inscribed now (Dwarf Minor Runes, Rune Use).',
          },
          { name: 'Rolls', text: 'The Evil Jester Mask, the Weaponsmith’s Maintenance, the Witch’s potion.' },
          {
            name: 'Choices',
            text: 'The Bounty Hunter’s mark, the Wood Elf Hunter’s prey, the Imperial Assassin’s poison, a Fluctuating Form.',
          },
          {
            name: 'What follows',
            text: 'A warrior who takes Mandrake Root, Crimson Shade or Mad Cap Mushrooms now rolls for the side effect after the battle (C1).',
          },
        ],
        rules: [{ label: 'the entry of the item, spell or Hired Sword', to: '' }],
        app: 'A drug taken now asks for its roll after the battle. The roll sheet asks whether the dose is used up.',
      },
      {
        id: 'A7',
        group: 'Table',
        title: 'Set up the terrain',
        who: 'All players.',
        text: "Follow the scenario. Where it says nothing else, the players take turns placing one piece of terrain each, on an area of about 4' × 4'.",
        subs: [
          { name: 'How much', text: 'Use all the terrain you have. A crowded table makes a closer game.' },
          {
            name: 'Fixed pieces',
            text: 'A scenario may fix a piece, such as the objective building in the middle of the table.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 85–92', to: '' },
          { label: 'the scenario', to: '' },
        ],
      },
      {
        id: 'A8',
        group: 'Table',
        title: 'Set up the warbands',
        who: 'Every warrior who takes part (W1). Who stays behind (W3) is not placed.',
        text: 'Follow the scenario. The usual way, as in Skirmish, is this.',
        subs: [
          { name: 'Roll-off', text: 'Each player rolls a D6. The higher roll decides who sets up first.' },
          { name: 'First warband', text: 'Its player picks a table edge and places all his warriors within 8" of it.' },
          { name: 'Second warband', text: 'Placed within 8" of the opposite edge.' },
          { name: 'Attacker and defender', text: 'In such a scenario, the scenario says who sets up first and where.' },
          {
            name: 'Special deployment',
            text: 'Comes after that: warriors who infiltrate or scout, then re-deployments (the Spy; Send False Signals before the Expert Tactician), then the traps of the Big Game Hunter.',
          },
          { name: 'Conch Shell Horn', text: 'Re-rolls the roll for who sets up first.' },
        ],
        rules: [
          { label: 'Rulebook pp. 86–92', to: '' },
          { label: 'the scenario', to: '' },
          { label: 'the entry of the skill or Hired Sword', to: '' },
        ],
      },
      {
        id: 'A9',
        group: 'Table',
        title: 'The first turn',
        who: 'All players.',
        text: 'Follow the scenario. The usual way: each player rolls a D6, and the higher roll takes the first turn.',
        subs: [
          { name: 'Attacker and defender', text: 'In many such scenarios the attacker goes first.' },
          { name: 'Conch Shell Horn', text: 'Re-rolls this roll as well.' },
          { name: 'Three or more warbands', text: 'The multiplayer rules give the order of play.' },
        ],
        rules: [
          { label: 'Rulebook pp. 86–92', to: '' },
          { label: 'the scenario', to: '' },
        ],
        app: '“Start the game night” is the button under “New battle” (A1): it opens the battle’s page. From here on, every warrior taken out of action goes into its protocol.',
      },
    ],
  },
  {
    id: 'B',
    title: 'The battle',
    intro:
      'The players take turns. A turn has a start and four phases, always in this order. In the hand-to-hand phase both sides fight, whoever’s turn it is. Only warriors who were set up take part (W1); who stayed behind (W3) is not there.',
    steps: [
      {
        id: 'B0',
        group: 'Start of the turn',
        title: 'Start of your turn',
        who: 'The player whose turn begins, and his warriors who are stupid or subject to Animosity. For the Rout test the warband is everyone who was set up, Hired Swords included: a warrior who stayed behind (W3) is neither counted in it nor out of action.',
        text: 'Before the first phase, in this order.',
        subs: [
          {
            name: 'Rout test',
            text: 'Due if a quarter (25%) or more of your warband is out of action. Roll 2D6: equal to or under your leader’s Leadership, you fight on. Higher, your warband routs: the battle ends at once and you have lost.',
          },
          {
            name: 'Who counts otherwise',
            text: 'Out of action as half a model: Goblins and Cave Squigs of an Orc Mob, Hobgoblins of the Sons of Hashut. Out of action not at all: Swabbies, the Peasants of the Battle Monks, Sabretusks of the Maneaters. The Snotlings of the Night Goblins are one model together. A Ninja is no part of the warband, and a wagon is no warrior. A Wardog counts like a warrior. If the Ogre Hunter is out of action, the test is due whatever the number.',
          },
          {
            name: 'Whose Leadership',
            text: 'If the leader is out of action or stunned, the highest Leadership among your warriors who are neither. A Hired Sword’s Leadership is never used.',
          },
          {
            name: 'Routing by choice',
            text: 'Instead of testing you may rout, but only in a turn in which a test is due.',
          },
          {
            name: 'Stupidity',
            text: 'Each stupid warrior tests 2D6 against his Leadership. Passed or failed, the result holds until the start of your next turn.',
          },
          {
            name: 'Animosity',
            text: 'Roll a D6 for each Orc or Goblin Henchman who is not in hand-to-hand combat. On a 1 roll again on the Animosity table.',
          },
          { name: 'Other rules', text: 'Anything else that says “at the start of the turn”.' },
        ],
        rules: [
          { label: 'Rulebook pp. 22–23, 105', to: '' },
          { label: 'Leadership and Psychology', to: '/rules?c=leadership-psychology' },
          { label: 'FAQ', to: 'https://mordheimer.net/docs/faqs' },
        ],
      },
      {
        id: 'B1',
        group: 'The four phases',
        title: 'Recovery',
        who: 'The fleeing, knocked down and stunned warriors of the player whose turn it is.',
        text: 'Your fleeing and fallen warriors come back, in this order.',
        subs: [
          {
            name: 'Rally',
            text: 'Each of your fleeing warriors tests 2D6 against his Leadership. Passed: he stops and may turn to face any way; he does not move or shoot this turn but may cast spells. Failed: he flees on, 2D6" towards the nearest table edge, and is out of the battle if he reaches it. He cannot rally while the closest model to him is an enemy; fleeing, stunned, knocked down and hidden models do not count for that.',
          },
          {
            name: 'Stand up',
            text: 'Your knocked down warriors may stand up. This turn they move at half rate and may shoot and cast spells, but cannot charge or run. In hand-to-hand combat they cannot move away and they strike last.',
          },
          {
            name: 'Come round',
            text: 'Your stunned warriors become knocked down. They stand up in your next Recovery phase at the earliest.',
          },
          { name: 'Other rules', text: 'Items and skills that say “in the Recovery phase”.' },
        ],
        rules: [
          { label: 'Rulebook pp. 8, 16–17', to: '' },
          { label: 'Recovery', to: '/rules?c=recovery' },
          { label: 'Wounds and Injuries', to: '/rules?c=wounds-and-injuries' },
        ],
      },
      {
        id: 'B2',
        group: 'The four phases',
        title: 'Movement',
        who: 'The warriors of the player whose turn it is. Those in hand-to-hand combat stay where they are.',
        text: 'Always in this order: charges, compulsory moves, everything else.',
        subs: [
          {
            name: 'Declare charges',
            text: 'Name every charger and his target before any model moves, without measuring. The target must be in sight; an unseen enemy within 4" who is not hidden takes an Initiative test to find.',
          },
          {
            name: 'Fear and frenzy',
            text: 'A warrior who wants to charge an enemy he fears tests his Leadership first; failed, he stays where he is, which is a failed charge. A warrior charged by an enemy he fears tests once the charge is in range; failed, he needs 6s to hit in this round. A frenzied warrior must charge if an enemy is in range.',
          },
          {
            name: 'Move the chargers',
            text: 'At double Movement, by the most direct way into base contact. One unengaged enemy within 2" of the way may intercept. Out of reach is a failed charge: a normal move towards the target, and no shooting this turn.',
          },
          { name: 'Compulsory moves', text: 'Fleeing warriors, and everything else that has to move.' },
          {
            name: 'Remaining moves',
            text: 'Every other warrior may move up to his Movement. He may run at double Movement if no enemy was within 8" of him at the start of the turn, checked after the charges were declared; fleeing, stunned, knocked down and hidden enemies do not count. A runner does not shoot.',
          },
          {
            name: 'On the way',
            text: 'Climbing (an Initiative test, up to his Movement, no running), jumping down (an Initiative test for each full 2", at most 6"), jumping a gap (at most 3", an Initiative test), crawling 2" while knocked down.',
          },
          {
            name: 'Hide',
            text: 'At the end of his move a warrior behind cover may be declared hidden, unless he ran, charged, fled or is stunned.',
          },
          { name: 'In combat', text: 'A warrior in hand-to-hand combat does not move.' },
        ],
        rules: [
          { label: 'Rulebook pp. 9–12', to: '' },
          { label: 'Movement', to: '/rules?c=movement' },
          { label: 'Leadership and Psychology', to: '/rules?c=leadership-psychology' },
        ],
      },
      {
        id: 'B3',
        group: 'The four phases',
        title: 'Shooting',
        who: 'The warriors of the player whose turn it is who may shoot, and his spellcasters.',
        text: 'One warrior at a time: choose him, name his target, then roll.',
        subs: [
          {
            name: 'Who may shoot',
            text: 'Every warrior once, with one weapon, at a target he can see. Not if he is in hand-to-hand combat, ran, failed a charge, rallied this turn, or is stunned or knocked down.',
          },
          {
            name: 'Target',
            text: 'The closest enemy, unless a farther one is easier to hit or the closer ones are stunned or knocked down. From more than 2" above the table he picks freely, except that enemies in his own building come first. Nobody shoots into a hand-to-hand combat.',
          },
          { name: 'Range', text: 'Measure only after naming the target. Out of range is a miss.' },
          {
            name: 'To hit',
            text: 'A D6 against his Ballistic Skill, with the modifiers for cover, long range, moving and the size of the target.',
          },
          { name: 'To wound', text: 'Strength against Toughness. A 6 may be a critical hit.' },
          { name: 'Saves', text: 'The armour save, changed by the Strength of the hit, or a ward save.' },
          {
            name: 'Injury',
            text: 'A warrior who loses his last wound rolls a D6: 1–2 knocked down, 3–4 stunned, 5–6 out of action.',
          },
          {
            name: 'Spells and prayers',
            text: 'Cast in this phase, one for each caster and turn: 2D6 equal to or over the Difficulty. A caster may cast in hand-to-hand combat and after running, but he does not shoot in the same turn.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 13–17', to: '' },
          { label: 'Shooting', to: '/rules?c=shooting' },
          { label: 'Wounds and Injuries', to: '/rules?c=wounds-and-injuries' },
          { label: 'Magic', to: 'https://mordheimer.net/docs/magic' },
        ],
      },
      {
        id: 'B4',
        group: 'The four phases',
        title: 'Hand-to-hand combat',
        who: 'Every warrior in base contact with an enemy, on both sides.',
        text: 'Every warrior in base contact with an enemy fights, on both sides.',
        subs: [
          {
            name: 'Who fights whom',
            text: 'A warrior touching several enemies chooses whom he attacks and may split his Attacks. Say so before rolling.',
          },
          {
            name: 'Order',
            text: 'Warriors who charged this turn strike first. Then by Initiative, highest first; equal Initiative rolls off. Several who strike first sort themselves by Initiative. A warrior who stood up this turn strikes last.',
          },
          {
            name: 'To hit',
            text: 'A D6 on the chart of Weapon Skill against Weapon Skill. A sword or a buckler may parry one blow in each phase.',
          },
          {
            name: 'To wound',
            text: 'Strength against Toughness, then saves and injury as in Shooting (B3). Each warrior causes at most one critical hit in each phase.',
          },
          {
            name: 'Enemies on the ground',
            text: 'Every attack against a knocked down warrior hits, and a wound he does not save takes him out of action. A stunned warrior is taken out of action by any enemy who can attack him. Neither is allowed to a warrior who is still fighting a standing enemy, nor to the warrior who put him down in this phase.',
          },
          {
            name: 'All alone',
            text: 'At the end of his own side’s phase, a warrior fighting two or more enemies with no friend within 6" tests 2D6 against his Leadership; knocked down, stunned and fleeing friends do not count. Failed, he breaks: every opponent hits him once automatically, then he flees 2D6".',
          },
          {
            name: 'Leaving',
            text: 'Nobody leaves a combat by choice. The optional rule for escaping from combat changes that.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 18–22, 117', to: '' },
          { label: 'Close Combat', to: '/rules?c=close-combat' },
          { label: 'Leadership and Psychology', to: '/rules?c=leadership-psychology' },
        ],
      },
      {
        id: 'B5',
        group: 'End',
        title: 'End of the turn',
        who: 'All players.',
        text: 'The turn is over when the last blow is struck.',
        subs: [
          {
            name: 'Scenario',
            text: 'Check what the scenario asks for at the end of a turn, such as who holds the objective.',
          },
          { name: 'Next turn', text: 'The other player’s turn begins with B0.' },
        ],
        rules: [{ label: 'the scenario', to: '' }],
        app: 'During the game night every warrior taken out of action is written into the protocol as it happens: who, and who did it.',
      },
      {
        id: 'B6',
        group: 'End',
        title: 'End of the battle',
        who: 'All warbands in the battle.',
        text: 'The battle ends when a warband fails its Rout test or routs by choice, or when the scenario’s own ending is reached. With two warbands the other side has won.',
        subs: [
          {
            name: 'Note down',
            text: 'For each warband its result, who is out of action, which Hero took out which enemy, and what the scenario awards, such as wyrdstone carried off.',
          },
          { name: 'Not out of action', text: 'A warrior who is only knocked down or stunned at the end.' },
          {
            name: 'Who took part',
            text: 'Everyone who was set up, whatever happened to him afterwards (W1, W2). Who stayed behind did not (W3).',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 22, 86–92', to: '' },
          { label: 'Leadership and Psychology', to: '/rules?c=leadership-psychology' },
          { label: 'the scenario', to: '' },
        ],
        app: 'A leader closes the battle and gives each warband its result. Two victories, or a draw beside a victory, are questioned before the battle closes.',
      },
    ],
  },
  {
    id: 'C',
    title: 'After the battle',
    intro:
      'Ten steps in this order, each warband for itself. What a warrior gets depends on whether he took part (W1 to W4). Rolls are made in front of the other player or a neutral witness; steps 1 to 3 are best done at the table, right after the battle. The tables are on the page “After the battle”.',
    steps: [
      {
        id: 'C1',
        group: 'The warriors',
        title: 'Injuries',
        who: 'Injuries: every warrior who was taken out of action in this battle (W2), and nobody else: not one who was only knocked down or stunned at the end, and not one who stayed behind. Drugs and curses: every warrior who took a drug for this battle (A6) or carries a lasting effect that asks for a roll after a battle, out of action or not.',
        text: 'Every warrior who was taken out of action rolls. Right after the injuries, drugs and curses ask for their rolls.',
        subs: [
          {
            name: 'Henchmen and Hired Swords',
            text: 'A D6 each. On 1–2 he is lost, on 3–6 he recovers. A few Hired Swords have a range of their own; their entry says so.',
          },
          {
            name: 'Heroes',
            text: 'A D66 on the Serious Injuries chart. Some results ask for more dice: Multiple Injuries (D6 further rolls), Arm Wound, Madness, Smashed Leg and Bitter Enmity (a D6 each), Deep Wound (D3 games).',
          },
          { name: 'Dramatis Personae', text: 'Roll as Heroes do.' },
          { name: 'Captured and Sold to the Pits', text: 'Played out with the other warband.' },
          {
            name: 'Games to miss',
            text: 'One that comes up here keeps the warrior out of the next battles of his warband (A5). This battle he fought: he gains its experience in C2.',
          },
          { name: 'The dead', text: 'A dead warrior’s weapons and equipment are lost with him.' },
          {
            name: 'A dead leader',
            text: 'The Hero with the next highest Leadership takes command. A tie goes to the one with more experience, then to a D6.',
          },
          {
            name: 'Drug rolls',
            text: 'After the injuries, for drugs taken for this battle (A6), such as Mandrake Root, Crimson Shade and Mad Cap Mushrooms. Each warrior who took one rolls.',
          },
          {
            name: 'Curses',
            text: 'A lasting effect that asks after a battle, such as Lycanthropy, is rolled now as well.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 78–80, 105, 111', to: '' },
          { label: 'Serious injuries', to: 'https://mordheimer.net/docs/campaigns' },
          { label: 'Tables', to: '/rules/post-battle' },
          { label: 'the entry of the item or effect', to: '' },
        ],
        app: 'Step 1 of the aftermath, opened with “Start the aftermath”. The rolls for drugs and curses stand on the same step.',
      },
      {
        id: 'C2',
        group: 'The warriors',
        title: 'Experience',
        who: 'Every Hero and every Henchman group that took part (W1, W2), also those taken out of action who lived. Nobody who stayed behind (W3) or is held captive (W4).',
        text: 'Add up what each Hero and each Henchman group earned, then roll the advances.',
        subs: [
          {
            name: 'Surviving',
            text: '+1 for every Hero and every Henchman group that took part and lives, also when taken out of action.',
          },
          { name: 'Winning leader', text: '+1 for the leader of the winning warband.' },
          {
            name: 'Enemies out of action',
            text: '+1 for a Hero for each enemy he put out of action. Henchmen earn nothing for this.',
          },
          { name: 'Scenario', text: 'What the scenario gives on top.' },
          {
            name: 'Underdog bonus',
            text: 'Every Hero and Henchman group of the warband with the lower rating earns it on top of the point for surviving, by the difference in rating: 51–75 +1, 76–100 +2, 101–150 +3, 151–300 +4, 301 or more +5.',
          },
          {
            name: 'Hired Swords',
            text: 'Gain experience as Henchmen do and roll their advances on the Heroes’ table. Dramatis Personae gain none, nor does a Hired Sword whose entry says so.',
          },
          {
            name: 'Advances',
            text: 'Whoever reaches a marked box rolls 2D6 on his table at once, with both players present. A Hero rolls for himself, a Henchman group once for all its men.',
          },
          {
            name: 'Who was away',
            text: 'A warrior who stayed behind or is held captive gains nothing, and the battle is not counted among the battles he fought.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 81–82, 105, 111', to: '' },
          { label: 'Experience', to: 'https://mordheimer.net/docs/campaigns/experience' },
          { label: 'Tables', to: '/rules/post-battle' },
        ],
      },
      {
        id: 'C3',
        group: 'Income',
        title: 'Exploration',
        who: 'Each Hero who took part and was not taken out of action. Henchmen never roll. A Hero who stayed behind (W3) rolls no die, unless a house rule of the campaign gives him one for games to miss (never after a Deep Wound).',
        text: 'The Heroes search the ruins.',
        subs: [
          { name: 'Dice', text: 'One D6 for each Hero who came through the battle without going out of action.' },
          { name: 'Winning', text: 'One more die if the warband won.' },
          {
            name: 'Extra dice',
            text: 'Those that skills, items and Hired Swords add. The skills and items of a Hero who rolls no die of his own add none.',
          },
          {
            name: 'Re-rolls',
            text: 'A die that is re-rolled (Wyrdstone Hunter) or changed (Tarot Cards) is settled before the count.',
          },
          {
            name: 'Shards',
            text: 'At most six dice count. Their total gives the shards: 1–5 one, 6–11 two, 12–17 three, 18–24 four, 25–30 five, 31–35 six, 36 or more seven.',
          },
          {
            name: 'Unusual places',
            text: 'Doubles, triples and more among the dice lead to one unusual place. The most numerous set counts, and of two sets of one size the higher number.',
          },
          { name: 'Playing the place', text: 'At once: its rolls, gold, finds and tests.' },
        ],
        rules: [
          { label: 'Rulebook p. 93', to: '' },
          { label: 'Income', to: 'https://mordheimer.net/docs/campaigns/income' },
          { label: 'Tables', to: '/rules/post-battle' },
        ],
      },
      {
        id: 'C4',
        group: 'Income',
        title: 'Sell wyrdstone',
        who: 'The warband as a whole.',
        text: 'Once in this sequence. Sell as many shards as you like in one lot and keep the rest for later.',
        subs: [
          {
            name: 'Price',
            text: 'By the number of shards sold and the size of the warband. Smaller lots pay more for each shard.',
          },
          {
            name: 'Size of the warband',
            text: 'Its warriors. Hired Swords do not count, except one who takes a Hero’s place, such as the Priest of Morr.',
          },
          { name: 'Where it goes', text: 'Into the treasury.' },
        ],
        rules: [
          { label: 'Rulebook pp. 78, 101, 105', to: '' },
          { label: 'Income', to: 'https://mordheimer.net/docs/campaigns/income' },
          { label: 'Tables', to: '/rules/post-battle' },
        ],
      },
      {
        id: 'C4+',
        group: 'Income',
        title: 'Upkeep, duties and lasting effects',
        who: 'Upkeep: each Hired Sword and Dramatis Persona who fought. Duties: a warband that owes any.',
        text: 'What the warband owes after a battle. The rulebook gives these no number of their own; here they come after the sale, when the gold is there.',
        subs: [
          {
            name: 'Upkeep',
            text: 'Every Hired Sword and Dramatis Persona is paid his fee after each battle he fought, the first included. Unpaid, he leaves, and a Hired Sword’s experience is lost.',
          },
          { name: 'Duties', text: 'What the warband owes besides, such as a Troll that is Always Hungry.' },
          {
            name: 'Lasting effects',
            text: 'None are rolled here. Drugs and curses follow the injuries (C1), and the tests before a battle belong to A3 of the next one.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 105, 111', to: '' },
          { label: 'the entry of the Hired Sword or warrior', to: '' },
        ],
        app: 'Shown after step 4 as “Upkeep and duties”, “Upkeep” or “Warband duties”, and only for a warband that has any of them.',
      },
      {
        id: 'C5',
        group: 'Trading',
        title: 'Available veterans',
        who: 'The warband as a whole.',
        text: 'Roll 2D6: the experience of the veterans you could hire this time. Nothing is hired yet.',
        subs: [
          {
            name: 'What it is for',
            text: 'Men added to a Henchman group that has experience (C8). Their experience together may not be more than the roll; what is left over is lost.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 78, 102', to: '' },
          { label: 'Trading', to: 'https://mordheimer.net/docs/campaigns/trading' },
        ],
      },
      {
        id: 'C6',
        group: 'Trading',
        title: 'Rare items',
        who: 'Each Hero who was not taken out of action in this battle and does not look for a Dramatis Persona (C7).',
        text: 'Each of these Heroes may look for one rare item: 2D6 equal to or over its rarity. What he finds may be bought now and goes into the stash.',
        subs: [
          { name: 'One each', text: 'One roll for each Hero, and one item for each roll that succeeds.' },
          {
            name: 'Who stayed behind',
            text: 'A Hero who stayed behind (W3) was not taken out of action and may search, unless a house rule of the campaign bars one who sat out with games to miss. A captive (W4) cannot, and a Hero recovering from a Deep Wound does nothing at all until he is back.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 78, 80, 103', to: '' },
          { label: 'Trading', to: 'https://mordheimer.net/docs/campaigns/trading' },
        ],
      },
      {
        id: 'C7',
        group: 'Trading',
        title: 'Dramatis Personae',
        who: 'Any number of Heroes who were not taken out of action in this battle and did not look for a rare item (C6). Henchmen do not search.',
        text: 'Send Heroes to look for a Dramatis Persona if you want to hire one.',
        subs: [
          { name: 'The roll', text: 'A D6 for each searcher. A roll under his Initiative finds the character.' },
          {
            name: 'One of each',
            text: 'A warband may have only one of each character, however many searchers find him.',
          },
          { name: 'Fees', text: 'The hire fee now, the upkeep after each battle he fights, the first included (C4+).' },
          {
            name: 'What he is',
            text: 'He gains no experience, rolls his injuries as a Hero does, and his equipment stays his alone.',
          },
        ],
        rules: [
          { label: 'Rulebook p. 111', to: '' },
          { label: 'Trading', to: 'https://mordheimer.net/docs/campaigns/trading' },
        ],
      },
      {
        id: 'C8',
        group: 'Trading',
        title: 'Recruits & common items',
        who: 'The warband as a whole. Whoever joins now took no part in this battle (W6).',
        text: 'In any order, and as often as you like.',
        subs: [
          {
            name: 'New warriors',
            text: 'Hire new warriors and Hired Swords. A new warrior’s first dagger is free; a Hired Sword’s hire fee is paid now.',
          },
          {
            name: 'Experienced Henchmen',
            text: 'Men added to a Henchman group that has experience take theirs out of the veterans rolled in C5 and cost 2 gc for each point on top of the price.',
          },
          { name: 'Common items', text: 'Buy as many as you like at their fixed price.' },
          { name: 'Selling', text: 'Equipment sells for half its list price.' },
          {
            name: 'Rare items for recruits',
            text: 'A new recruit buys only common items. He can be given rare items the warband has found (C6) in C9.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 78, 102–104', to: '' },
          { label: 'Trading', to: 'https://mordheimer.net/docs/campaigns/trading' },
        ],
      },
      {
        id: 'C9',
        group: 'Trading',
        title: 'Reallocate equipment',
        who: 'All warriors of the warband and its stash.',
        text: 'Swap equipment between your warriors as you like, as far as each of them may use it.',
        subs: [
          {
            name: 'Hired Swords and Dramatis Personae',
            text: 'Keep their own equipment. None is bought for them, and none of theirs is passed on.',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 78, 105, 111', to: '' },
          { label: 'Trading', to: 'https://mordheimer.net/docs/campaigns/trading' },
        ],
      },
      {
        id: 'C10',
        group: 'Close',
        title: 'Warband rating',
        who: 'The whole warband, including warriors who will miss the next battle.',
        text: 'Work the rating out anew. The warband is ready for its next battle, which begins with A1.',
        subs: [
          {
            name: 'Rating',
            text: '5 for each warrior plus his experience, 20 plus its experience for a large creature, and what each Hired Sword and Dramatis Persona adds by his entry.',
          },
          {
            name: 'What it is for',
            text: 'The lowest rating rolls for the next scenario (A1), and the difference in rating gives the underdog bonus (C2).',
          },
        ],
        rules: [
          { label: 'Rulebook pp. 77–78', to: '' },
          { label: 'Campaigns', to: 'https://mordheimer.net/docs/campaigns' },
        ],
        app: 'After the last step, “Mark after battle N” freezes the warband as a version and lists for everyone what has changed since the last mark.',
      },
    ],
  },
];
export const SEQUENCE_WHO_INTRO =
  'Every step says who it applies to. What follows for a warrior depends on how he stands to this battle. The steps refer to these six cases as W1 to W6.';
export const SEQUENCE_WHO: SeqCase[] = [
  {
    id: 'W1',
    title: 'Takes part',
    when: 'He is set up in A8.',
    means: [
      'He acts in every turn of his side (B0 to B4) and counts for the Rout test.',
      'He gains experience and the battle is counted for him (C2), also if he is taken out of action and lives.',
      'A Hero rolls an exploration die (C3) and may look for a rare item (C6), unless he was taken out of action (W2).',
    ],
  },
  {
    id: 'W2',
    title: 'Taken out of action',
    when: 'He took part and was taken out of action during the battle. A warrior who is only knocked down or stunned at the end is not out of action.',
    means: [
      'He counts towards the quarter of the warband that makes a Rout test due (B0).',
      'He rolls for his injury (C1).',
      'If he lives, he gains experience like everyone who took part (C2).',
      'A Hero rolls no exploration die (C3) and looks for no rare item (C6).',
      'Games his injury makes him miss are the next battles of his warband, never this one (A5).',
    ],
  },
  {
    id: 'W3',
    title: 'Stays behind',
    when: 'A5 keeps him out of this battle: games to miss, an Old Battle Wound that rolled a 1, a condition he does not meet, or his player leaves him at home.',
    means: [
      'He is not set up and does nothing in the battle. He does not count for the Rout test.',
      'He cannot be taken out of action, so he rolls no injury (C1).',
      'He gains no experience, and the battle is not counted for him (C2).',
      'He rolls no exploration die and adds none through his skills and items (C3), unless a house rule of the campaign gives him one for games to miss.',
      'His lasting effects stay on him: he takes their tests before the battle (A3). One with games to miss, or left at home, needs no Crimson Shade or Mad Cap Mushrooms for it. After the battle there is nothing for him to roll (C1).',
      'He stays on the roster and counts in the rating (A4, C10).',
      'This battle is one of the games he had to miss. A round in which his warband does not play is not.',
    ],
  },
  {
    id: 'W4',
    title: 'Held captive',
    when: 'Another warband has held him since an earlier battle.',
    means: [
      'He counts as staying behind (W3) until he is back with his warband or lost for good.',
      'A warrior captured in this battle fought it: for this battle he is W2.',
    ],
  },
  {
    id: 'W5',
    title: 'Dead or gone before the battle',
    when: 'A lasting effect killed him or made him leave in A3.',
    means: [
      'He is struck from the roster before the warbands are fixed (A4) and is not in the rating.',
      'Nothing later in the sequence applies to him.',
    ],
  },
  {
    id: 'W6',
    title: 'Joins after the battle',
    when: 'He is hired in C8 or comes to the warband through a find in C3.',
    means: [
      'He took no part: nothing in C1 to C3 for this battle, and no upkeep for it (C4+).',
      'He counts in the rating from C10 on.',
    ],
  },
];
