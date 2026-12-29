/* The addresses of the two places that had odd ones (report #70, Rob, 24.10.2026): Home is /home and the account /account (the
   Quick Build has no account, its settings are /settings). The old /, /more and /more/reports only lead on to them. */
import { FLAVOUR } from '../flavour.ts';

export const HOME = '/home';
export const ACCOUNT = FLAVOUR === 'campaign' ? '/account' : '/settings';
export const MY_REPORTS = `${ACCOUNT}/reports`;
export const WHATS_NEW = `${ACCOUNT}/whats-new`;
/** The rulebook: a place of its own in the navigation, read without an account too (review of 25.12.2026, finding B9). */
export const RULES = '/rules';
export const POST_BATTLE_RULES = `${RULES}/post-battle`;
/** Every step before, during and after a battle; a step's anchor is `seq-<number>`. */
export const SEQUENCE_RULES = `${RULES}/sequence`;
