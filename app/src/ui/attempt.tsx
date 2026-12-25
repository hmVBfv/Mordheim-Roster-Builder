/* Work that runs beside the screen and may fail (review of 25.12.2026, finding T3). A bare `void work().then(…)` ends in the trail of
   a problem report at best, and the player waits for something that never comes. So one of the two is said each time:

     attempt(work, 'The copy was not made.')   the player asked for it: a notice says that it failed, and why
     inBackground(work)                        nobody asked, and the screen works without it: only the trail notes it

   The notice belongs to the app, not to the screen (the Shell draws it): it is still there when the action has already left the screen
   it began on. A form in an open sheet says it itself, beside its fields – a sheet covers this notice. */
import { useSyncExternalStore } from 'react';
import { errorText } from '../account/api.ts';
import { addFailure } from '../bugs/trail.ts';
import { Notice } from './Notice.tsx';

/** Long enough to read a sentence on what to do. */
export const FAILURE_MS = 10_000;

let failure: { id: number; text: string } | null = null;
let count = 0;
const listeners = new Set<() => void>();

function show(next: typeof failure): void {
  failure = next;
  for (const f of listeners) f();
}

/** `failed`: what did not work, as a sentence. */
export function attempt(work: Promise<unknown>, failed: string): void {
  work.catch((e: unknown) => {
    addFailure(e);
    show({ id: ++count, text: `${failed} ${errorText(e)}` });
  });
}

export function inBackground(work: Promise<unknown>): void {
  work.catch(addFailure);
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export function FailureNotice() {
  const f = useSyncExternalStore(subscribe, () => failure);
  return f && <Notice key={f.id} text={f.text} ms={FAILURE_MS} alert onDone={() => show(null)} />;
}

/** For tests: nothing has failed yet. */
export const resetFailure = () => show(null);
