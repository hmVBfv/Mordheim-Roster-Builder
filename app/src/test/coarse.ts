/* A device with a touch screen, for the tests of what a finger gets instead of a field (ui/DiceField.tsx). Undo with
   `vi.unstubAllGlobals()`. */
import { vi } from 'vitest';

export function coarsePointer(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(any-pointer: coarse)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
