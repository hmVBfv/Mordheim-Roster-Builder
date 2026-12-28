/* The one place that decides who may do what (docs/security.md, section 4;
   ADR 0011): `can(actor, action, target)`. Every route names its action, a
   hook in app.ts asks `can()` before the handler runs, and a route without an
   action refuses to register – so no endpoint can check rights on its own or
   forget to. Every action also has its row in the leak-test matrix
   (server/test/leak-matrix.ts); the test fails for an action without one.

   Phase 3g brings accounts. The actor is whoever the session cookie names:
   nobody (null), someone between password and authenticator code
   (`pending`), or a signed-in user. An admin – and later a leader – must have
   the authenticator set up (ADR 0008); until then such an account may only
   look after itself.

   Phase 3h brings the first target: a warband. An action with `owner`
   needs a signed-in user at the door (the hook in app.ts) and, once the
   handler has loaded the warband, `can(actor, action, warband)` again – only
   its owner gets through; everyone else is told it does not exist (404).
   Not even the admin sees another's warband (concept.md: no special access
   to content).

   Phase 4a brings campaigns. A campaign action names what the actor must be
   in it – a member (leader, player or viewer), a player (leader or player),
   or a leader – and the handler asks `can(actor, action, { role })` with the
   actor's role there. Someone outside the campaign is told it does not exist
   (404); a member without the right gets a 403. Only an admin must have the
   authenticator set up (ADR 0030, which replaces ADR 0008's rule for leaders):
   anybody starts a campaign, as its first leader, and leads it with all of it. */

import type { CampaignRole } from './campaigns.ts';

export interface Actor {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  /** The authenticator is set up. */
  totp: boolean;
  sessionId: string;
  /** Password right, authenticator code still due. */
  pending: boolean;
  /** A bug token, not an account (bug-tokens.ts): it may do the actions that name `token: true` and nothing else. */
  token?: true;
}

/** totp: signed in with the authenticator set up. */
type Who = 'public' | 'pending' | 'user' | 'totp' | 'admin';
type TargetKind = 'owner' | 'member' | 'player' | 'leader';
/** `token: true`: a bug token may do this too (ADR 0019). Anything without it is closed to a token. */
interface Def {
  who: Who;
  target?: TargetKind;
  token?: true;
}

export const ACTIONS = {
  /** GET /api/v1/health – for roster-deploy, the container healthcheck and roster-alive. */
  'health.read': { who: 'public' },
  /** The static files of the app's campaign build – the same for everyone, no data in them. */
  'app.files': { who: 'public' },
  /** Who am I: the signed-in user, or nobody. */
  'auth.me': { who: 'public' },
  'auth.login': { who: 'public' },
  /** The authenticator's code after the password. */
  'auth.totp': { who: 'pending' },
  'auth.logout': { who: 'user' },
  'auth.sessions.read': { who: 'user' },
  'auth.sessions.revoke': { who: 'user' },
  /** A one-time link: whether it is still good, and using it. */
  'invites.read': { who: 'public' },
  'invites.accept': { who: 'public' },
  'account.password': { who: 'user' },
  /** The name the others see: set, changed or cleared (then it is the username) – one's own only. */
  'account.displayName': { who: 'user' },
  'account.totp': { who: 'user' },
  'admin.users.read': { who: 'admin' },
  'admin.users.write': { who: 'admin' },
  'admin.invites.read': { who: 'admin' },
  'admin.invites.write': { who: 'admin' },
  /** Who signed in when, from where (Rob, 03.10.2026: log data next to logins). */
  'admin.logins.read': { who: 'admin' },
  'admin.audit.read': { who: 'admin' },
  /** Where and with what one person signed in (wish #69, Rob, 24.10.2026): the last few sign-ins and each device's first time, with a rough place. The admin with the authenticator, and nobody else – not the person themselves, not a leader, not the bug token. */
  'admin.signins.read': { who: 'admin' },
  /** The live stream (ADR 0020): whoever is signed in hears that something changed – a campaign they are in, or the sync of their warbands – never what. Who is told of which change is decided by live.ts from the visibility the audit log carries. */
  'events.read': { who: 'user' },
  /** One's own warbands: the list, and what changed since a cursor (GET /sync). */
  'warbands.list': { who: 'user' },
  /** A new warband of one's own (made, imported or copied). */
  'warbands.create': { who: 'user' },
  /** A warband, its versions and draft – its owner only. */
  'warband.read': { who: 'user', target: 'owner' },
  /** A new version, the draft, removing and bringing back – its owner only. */
  'warband.write': { who: 'user', target: 'owner' },
  /** One's own Library (ADR 0023): ideas, later factions, NPCs, groups and scenarios – the owner only, the admin not even. */
  'library.read': { who: 'user' },
  'library.write': { who: 'user' },
  /** Taking out one entry of one's own Library – the owner only; for anyone else it does not exist. */
  'library.remove': { who: 'user', target: 'owner' },
  /** Who else is signed up – names only – to send a copy to (Rob, 05.10.2026). */
  'people.list': { who: 'user' },
  /** One's shares: sent, and waiting to be answered. */
  'shares.read': { who: 'user' },
  /** Sharing a copy (to a player or as a code), and looking up or taking a code. */
  'shares.create': { who: 'user' },
  /** Taking or declining a copy sent to oneself – its recipient only. */
  'share.answer': { who: 'user', target: 'owner' },
  /** Taking back one's share – its sender only. */
  'share.revoke': { who: 'user', target: 'owner' },
  /** The rules index's texts (server/src/routes-rulebook.ts): anybody signed in, nobody else – they are Games Workshop's. */
  'rulebook.read': { who: 'user' },
  /** One's campaigns. */
  'campaigns.list': { who: 'user' },
  /** Starting a campaign, as its first leader – anybody (ADR 0030, Rob, 30.10.2026: the authenticator is for the admin's things). */
  'campaigns.create': { who: 'user' },
  /** A campaign: its members, the warbands entered and their state – every member (ADR 0002: mechanics open). */
  'campaign.read': { who: 'user', target: 'member' },
  /** A warband entered in the campaign, someone else's included – every member. */
  'campaign.warband.read': { who: 'user', target: 'member' },
  /** Entering a warband of one's own, or withdrawing it – leaders and players. */
  'campaign.enrol': { who: 'user', target: 'player' },
  /** Name, members and roles, confirming warbands – leaders, with the authenticator. */
  'campaign.manage': { who: 'user', target: 'leader' },
  /** Deleting the campaign for everyone (a tombstone; the admin can bring it back) – leaders, with the authenticator (Rob, 19.10.2026). */
  'campaign.delete': { who: 'user', target: 'leader' },
  /** Filing the campaign away in one's own list, or taking it back – every member, for themselves. */
  'campaign.archive': { who: 'user', target: 'member' },
  /** The campaign's map by hand: giving a foothold or taking it, deciding on suggestions – leaders alone, with a reason. Every member reads the map with the campaign. */
  'map.correct': { who: 'user', target: 'leader' },
  /** Suggesting such a correction to the leaders – leaders and players. */
  'map.suggest': { who: 'user', target: 'player' },
  /** Setting up a battle and writing its protocol, deciding corrections – leaders only (ADR 0010). */
  'battle.write': { who: 'user', target: 'leader' },
  /** A correction of the protocol – leaders and players; they see it live and propose (concept.md 4.5). */
  'battle.propose': { who: 'user', target: 'player' },
  /** Marking one's warband "after battle N" – its player (phase 4a4). */
  'battle.mark': { who: 'user', target: 'player' },
  /** Confirming the version of one's warband that goes into a battle – its player, or a leader for them. */
  'battle.confirm': { who: 'user', target: 'player' },
  /** A captive of a battle: his captors' player asks or decides, his own player answers – nobody for them, not even a leader. */
  'battle.captive': { who: 'user', target: 'player' },
  /** Writing one's notes (and a leader correcting another's words) – leaders and players, not viewers. */
  'notes.write': { who: 'user', target: 'player' },
  /** Questions to players (phase 4b3): every member reads – a leader all of them, the one asked their own (ADR 0011). */
  'questions.read': { who: 'user', target: 'member' },
  /** Asking a question and changing or withdrawing it: leaders alone, with the authenticator. */
  'questions.write': { who: 'user', target: 'leader' },
  /** Answering with a note – leaders and players; only the one it is asked of gets through. */
  'questions.answer': { who: 'user', target: 'player' },
  /** The world – factions, NPCs, reputation (phase 4b3b): mechanics, so every member reads it, viewers too (ADR 0002). */
  'world.read': { who: 'user', target: 'member' },
  /** Writing the world: leaders alone, with the authenticator – a leader puts an NPC there when the players may know it exists. */
  'world.write': { who: 'user', target: 'leader' },
  /** The backstory – what came before the app, told in sections: every member reads it (it is the story the players lived), a leader brings it in. */
  'backstory.read': { who: 'user', target: 'member' },
  'backstory.write': { who: 'user', target: 'leader' },
  /** The leaders' plan for a battle – the red thread the battle and its chapter should follow: leaders, read and write. */
  'plans.read': { who: 'user', target: 'leader' },
  'plans.write': { who: 'user', target: 'leader' },
  /** Hidden NPC warbands (wish #79): reference and TTS data of the game master, read and written by the campaign's leaders alone, with the authenticator. */
  'npcwarband.read': { who: 'user', target: 'leader' },
  'npcwarband.write': { who: 'user', target: 'leader' },
  /** Opponents – groups of profiles and the campaign's own skills: leaders, read and write – for the rest they are not there. */
  'opponents.read': { who: 'user', target: 'leader' },
  'opponents.write': { who: 'user', target: 'leader' },
  /** The style guide of the AI pack (phase 4b4a): the campaign's leaders, read and write – for the rest it is not there. */
  'style.read': { who: 'user', target: 'leader' },
  'style.write': { who: 'user', target: 'leader' },
  /** Chapters as drafts (phase 4b5b): the campaign's leaders read, write, publish and throw away – for the rest they are not there. */
  'drafts.read': { who: 'user', target: 'leader' },
  'drafts.write': { who: 'user', target: 'leader' },
  /** Scenarios (phase 4b3c): every member reads – the released ones; a draft only a leader sees (ADR 0011). */
  'scenarios.read': { who: 'user', target: 'member' },
  /** Writing, releasing and taking out a draft: leaders alone, with the authenticator. */
  'scenarios.write': { who: 'user', target: 'leader' },
  /** Problem reports (phase 4c1): anyone signed in sends one and reads their own with its status; the reporter never reads another's. */
  'bugs.report': { who: 'user' },
  'bugs.mine': { who: 'user' },
  /** Reading every report and sorting them (status, severity, area): the admin, with the authenticator – and the bug token (phase 4c2, ADR 0019), which does these two and nothing else. */
  'bugs.read': { who: 'admin', token: true },
  'bugs.write': { who: 'admin', token: true },
  /** The background – the truth behind the story, ADR 0002 – read by the campaign's leaders alone, with the authenticator (phase 4b1). */
  'background.read': { who: 'user', target: 'leader' },
  /** Writing the background, taking entries out and revealing: leaders alone, with the authenticator (phase 4b1). */
  'background.write': { who: 'user', target: 'leader' },
} as const satisfies Record<string, Def>;

export type Action = keyof typeof ACTIONS;

export const isAction = (a: unknown): a is Action => typeof a === 'string' && Object.hasOwn(ACTIONS, a);

/** Whether a bug token may do this action at all (ADR 0019). */
export const tokenMay = (action: Action): boolean => (ACTIONS[action] as Def).token === true;

/** Actions an account may use before its required authenticator is set up:
    looking after itself, and leaving. */
const SELF_CARE: ReadonlySet<Action> = new Set([
  'auth.me',
  'auth.logout',
  'auth.sessions.read',
  'auth.sessions.revoke',
  'account.password',
  'account.displayName',
  'account.totp',
]);

/** An admin must have the authenticator (ADR 0008). */
export const mustSetUpTotp = (a: Actor) => a.isAdmin && !a.totp;

/** What an action may be aimed at: something with an owner (a warband, a
    share), or a campaign, given as the actor's role in it (null: none). */
export type Target = { ownerId: string } | { role: CampaignRole | null };

/** can(actor, action[, target]). Without a target an action with one only
    asks who is at the door; the handler asks again with the target. */
export function can(actor: Actor | null, action: Action, target?: Target): boolean {
  const def: Def = ACTIONS[action];
  if (!canAtDoor(actor, def, action)) return false;
  if (!target || !def.target) return true;
  if (def.target === 'owner') return 'ownerId' in target && actor!.id === target.ownerId;
  const role = 'role' in target ? target.role : null;
  if (!role) return false;
  if (def.target === 'member') return true;
  if (def.target === 'player') return role === 'leader' || role === 'player';
  return role === 'leader';
}

function canAtDoor(actor: Actor | null, def: Def, action: Action): boolean {
  const who = def.who;
  // a bug token does exactly the actions that name it, whatever `who` says
  if (actor?.token) return def.token === true;
  if (who === 'public') return true;
  if (!actor) return false;
  if (who === 'pending') return actor.pending;
  if (actor.pending) return false;
  if (mustSetUpTotp(actor) && !SELF_CARE.has(action)) return false;
  if (who === 'user') return true;
  if (who === 'totp') return actor.totp;
  return actor.isAdmin;
}
