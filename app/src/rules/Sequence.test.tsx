/* The page of the sequence of play: a list first, a step in full when asked for. */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { SEQUENCE } from './sequence.ts';

const flavour = vi.hoisted(() => ({ name: 'campaign' }));
vi.mock('../flavour.ts', () => ({
  get FLAVOUR() {
    return flavour.name;
  },
  APP_NAME: 'Mordheim Campaign',
}));

beforeAll(loadScreens, SCREENS_MS);
afterEach(() => {
  cleanup();
  flavour.name = 'campaign';
});

async function at(path: string) {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Sequence of play' });
  return view;
}

const rows = () => [...document.querySelectorAll<HTMLDetailsElement>('details[id^="seq-"]')];
const opened = () => rows().filter((r) => r.open);
const row = (id: string) => document.getElementById(`seq-${id}`) as HTMLDetailsElement;
const head = (id: string) => row(id).querySelector('summary')!;
const B2 = SEQUENCE[1]!.steps.find((s) => s.id === 'B2')!;

describe('the sequence of play', () => {
  it('opens as a list of numbers and names', async () => {
    await at('/rules/sequence');
    expect(rows()).toHaveLength(33);
    expect(opened()).toEqual([]);
    expect(head('B2').textContent).toBe('B2 Movement');
    for (const s of SEQUENCE.flatMap((p) => p.steps)) expect(document.body.textContent).not.toContain(s.text);
    expect(screen.queryByText('Who:')).toBeNull();
  });

  it('unfolds a step where it stands, and folds it again', async () => {
    const user = userEvent.setup();
    await at('/rules/sequence');
    await user.click(head('B2'));
    await waitFor(() => expect(within(row('B2')).getByText('Who:')).toBeTruthy());
    expect(row('B2').querySelectorAll('ol > li')).toHaveLength(8);
    expect(B2.subs).toHaveLength(8);

    await user.click(head('A1'));
    await waitFor(() => expect(within(row('A1')).getByText('Who:')).toBeTruthy());
    expect(row('B2').open).toBe(true);

    await user.click(head('B2'));
    await waitFor(() => expect(within(row('B2')).queryByText('Who:')).toBeNull());
    expect(row('A1').open).toBe(true);
  });

  it('opens and closes everything at once', async () => {
    const user = userEvent.setup();
    await at('/rules/sequence');
    await user.click(screen.getByRole('button', { name: 'Open all' }));
    expect(opened()).toHaveLength(33);
    await user.click(screen.getByRole('button', { name: 'Close all' }));
    expect(opened()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Open all' })).toBeTruthy();
  });

  it('keeps the few words of a part folded under its heading', async () => {
    const user = userEvent.setup();
    await at('/rules/sequence');
    const part = screen.getByRole('button', { name: 'B · The battle' });
    expect(screen.queryByText(/The players take turns/)).toBeNull();
    await user.click(part);
    expect(screen.getByText(/The players take turns/)).toBeTruthy();
    expect(part.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows one part when the address asks for it', async () => {
    await at('/rules/sequence?p=b');
    expect(rows().map((r) => r.id)).toEqual(['B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6'].map((n) => `seq-${n}`));
    const nav = screen.getByRole('navigation', { name: 'Parts' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('aria-current')]),
    ).toEqual([
      ['All', null],
      ['Before', null],
      ['Battle', 'page'],
      ['After', null],
      ['Who', null],
    ]);
  });

  it('opens the row a mark names, and shows all where the part asked for would hide it', async () => {
    await at('/rules/sequence?p=a#seq-C4+');
    await waitFor(() => expect(row('C4+').open).toBe(true));
    expect(rows()).toHaveLength(33);
    expect(opened()).toHaveLength(1);
  });

  it('links a number that exists to its row, and nothing that only looks like one', async () => {
    const user = userEvent.setup();
    await at('/rules/sequence#seq-A5');
    const w3 = await within(row('A5')).findByRole('link', { name: 'W3' });
    expect(w3.getAttribute('href')).toBe('/rules/sequence#seq-W3');
    await user.click(screen.getByRole('button', { name: 'Open all' }));
    const names = [...document.querySelectorAll('details[id^="seq-"] a')].map((a) => a.textContent);
    expect(names).toContain('C4+');
    expect(names.some((n) => n === 'D6' || n === '4+')).toBe(false);
  });

  it('leads from a number to its row, also from a part of its own', async () => {
    const user = userEvent.setup();
    await at('/rules/sequence?p=a');
    await user.click(head('A5'));
    await user.click(await within(row('A5')).findByRole('link', { name: 'W3' }));
    await waitFor(() => expect(row('W3').open).toBe(true));
    expect(row('A5').open).toBe(true);
    expect(rows()).toHaveLength(33);
  });

  it('gives a page reference as words and a chapter as a link', async () => {
    await at('/rules/sequence#seq-B2');
    const b2 = within(row('B2'));
    expect((await b2.findByRole('link', { name: 'Movement' })).getAttribute('href')).toBe('/rules?c=movement');
    expect(b2.getByText('Rulebook pp. 9–12').closest('a')).toBeNull();
  });

  it('says what the app does in the campaign app only', async () => {
    const user = userEvent.setup();
    await at('/rules/sequence');
    await user.click(screen.getByRole('button', { name: 'Open all' }));
    expect(screen.getAllByText(/^In the app:/).length).toBeGreaterThan(5);
    cleanup();
    flavour.name = 'quickbuild';
    await at('/rules/sequence');
    await user.click(screen.getByRole('button', { name: 'Open all' }));
    expect(screen.queryByText(/^In the app:/)).toBeNull();
  });

  it('is all unfolded on paper, and as it was afterwards', async () => {
    const user = userEvent.setup();
    await at('/rules/sequence?p=b');
    await user.click(head('B3'));
    await waitFor(() => expect(row('B3').open).toBe(true));
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    expect(opened()).toHaveLength(33);
    act(() => void window.dispatchEvent(new Event('afterprint')));
    await waitFor(() => expect(opened().map((r) => r.id)).toEqual(['seq-B3']));
    expect(rows()).toHaveLength(7);
  });

  it('is linked from the Rules page', async () => {
    render(
      <MemoryRouter initialEntries={['/rules']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', { name: /^Sequence of play/ });
    expect(link.getAttribute('href')).toBe('/rules/sequence');
  });
});
