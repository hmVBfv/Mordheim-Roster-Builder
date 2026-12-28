/* Warbands with a man in captivity (core/test/support/captives.ts), on the server's rules. */
import { captiveSave } from '../../core/test/support/captives.ts';
import { gameData } from '../src/rules.ts';

export const save = (wb: string, name: string, hero: string, bid: string | null) =>
  captiveSave(gameData(), wb, name, hero, bid);
