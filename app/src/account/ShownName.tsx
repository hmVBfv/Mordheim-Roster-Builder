/* The name shown to the others (Rob, 28.12.2026): optional. Set, it is all they see; empty, they see the username. */
import { useState } from 'react';
import { SheetDialog } from '../ui/SheetDialog.tsx';
import ui from '../ui/ui.module.css';
import { useSheet } from '../ui/useSheet.ts';
import { api, errorText, type Me } from './api.ts';
import { signedIn } from './session.ts';

export function ShownNameRow({ user, onNotice }: { user: Me; onNotice: (t: string) => void }) {
  const { ref, open, close } = useSheet();
  const own = user.displayName === user.username ? '' : user.displayName;
  const [name, setName] = useState(own);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ user: Me }>('/account/display-name', { body: { displayName: name.trim() } });
      signedIn({ stage: 'full', user: r.user });
      close(() =>
        onNotice(
          r.user.displayName === r.user.username
            ? 'The others now see your username.'
            : `The others now see “${r.user.displayName}”.`,
        ),
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li>
      <span>
        Name shown to the others
        <small>{own ? 'The others see it, not your username' : 'None of its own: the others see your username'}</small>
      </span>
      <button
        type="button"
        className={ui.buttonQuiet}
        aria-label="Change the shown name"
        onClick={() => {
          setName(own);
          setError(null);
          open();
        }}
      >
        Change
      </button>
      <SheetDialog dialogRef={ref} labelledBy="shown-title">
        <form
          className={ui.page}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h2 id="shown-title">Name shown to the others</h2>
          <div className={ui.field}>
            <label className={ui.field}>
              <span>Shown name (optional)</span>
              <input
                className={ui.input}
                autoComplete="nickname"
                maxLength={64}
                aria-describedby="shown-hint"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <small id="shown-hint" className={ui.muted}>
              Left empty, the others see your username, the name you sign in with. Signing in does not change.
            </small>
          </div>
          {error && (
            <p className={`${ui.message} ${ui.error}`} role="alert">
              {error}
            </p>
          )}
          <div className={ui.actions}>
            <button type="button" className={ui.buttonQuiet} onClick={() => close()}>
              Cancel
            </button>
            <button type="submit" className={ui.button} disabled={busy}>
              Save the name
            </button>
          </div>
        </form>
      </SheetDialog>
    </li>
  );
}
