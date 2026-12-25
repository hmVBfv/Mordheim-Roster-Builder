/* The rules index: keywords A to Z over data/rulebook.json. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';
import { findEntries, loadIndex, type Entry } from './index.ts';

/* invented texts: the real ones are not in the repository */
const entry = (id: string, term: string, group: Entry['group'], text: string, faq = false): Entry => ({
  id,
  term,
  group,
  sources: [{ book: 'Living Rulebook: Rules', page: 11 }],
  blocks: [{ t: 'p', text }],
  ...(faq ? { faq: [{ q: `May ${term}?`, a: 'Yes.' }] } : {}),
});
const ENTRIES = [
  entry('fear', 'Fear', 'rules', 'A test for the frightened.', true),
  entry('hiding', 'Hiding', 'rules', 'Put a counter beside a hidden model.', true),
  entry('necromancy', 'Necromancy', 'magic', 'Spells of the dead.'),
];

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
beforeAll(loadScreens, SCREENS_MS);
beforeAll(async () => {
  await import('./Rules.tsx');
}, SCREENS_MS);
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      String(url).endsWith('/rulebook')
        ? new Response(JSON.stringify({ ENTRIES }), { headers: { 'content-type': 'application/json' } })
        : new Response('{"error":"unauthorized"}', { status: 401, headers: { 'content-type': 'application/json' } }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('the rules index', () => {
  it('finds an entry by the start of its name, then by mention', () => {
    expect(findEntries(ENTRIES, 'hid').named.map((e) => e.term)).toEqual(['Hiding']);
    expect(findEntries(ENTRIES, 'counter').mentioned.map((e) => e.term)).toEqual(['Hiding']);
  });

  it('is reached from the Rules tab, opens an entry and shows the FAQ under it', async () => {
    const user = userEvent.setup();
    at('/rules');
    await user.click(await screen.findByRole('link', { name: 'Index A–Z' }));
    await user.type(await screen.findByRole('searchbox', { name: 'Find a keyword' }), 'hiding');
    await user.click(await screen.findByText('Hiding', { selector: 'summary span' }));
    expect(await screen.findByRole('region', { name: 'FAQ on Hiding' })).toBeTruthy();
    expect(screen.getByText(/Source: Living Rulebook: Rules p\. 11/)).toBeTruthy();
  });

  it('keeps the answers of Tuomas Pirinen apart from the Ultimate FAQ, and names a source without a page', async () => {
    const both: Entry = {
      id: 'net',
      term: 'Net',
      group: 'equipment',
      sources: [{ book: 'FAQ from Tuomas' }],
      blocks: [],
      faq: [
        { q: 'Once?', a: 'No.' },
        { q: 'Again?', a: 'Yes.', by: 'Tuomas Pirinen' },
      ],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ENTRIES: [both] }), { headers: { 'content-type': 'application/json' } }),
      ),
    );
    at('/rules?v=index&e=net');
    const faq = await screen.findByRole('region', { name: 'FAQ on Net' });
    expect(
      within(faq)
        .getAllByRole('heading')
        .map((h) => h.textContent),
    ).toEqual(['Ultimate FAQ', 'FAQ from Tuomas Pirinen']);
    expect(screen.getByText('Source: FAQ from Tuomas')).toBeTruthy();
  });

  it('keeps a copy for the table without a connection, outside localStorage, and drops it after signing out', async () => {
    const held = new Map<string, Response>();
    vi.stubGlobal('caches', {
      open: async () => ({
        put: async (k: string, r: Response) => {
          held.set(k, r);
        },
        match: async (k: string) => held.get(k)?.clone(),
      }),
      delete: async () => {
        held.clear();
        return true;
      },
    });
    localStorage.setItem('roster.rulebook', '[]');
    await loadIndex();
    await vi.waitFor(() => expect(held.size).toBe(1));
    expect(localStorage.getItem('roster.rulebook')).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      }),
    );
    expect((await loadIndex()).map((e) => e.term)).toEqual(['Fear', 'Hiding', 'Necromancy']);

    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('{"error":"unauthorized"}', { status: 401, headers: { 'content-type': 'application/json' } }),
      ),
    );
    expect(await loadIndex()).toEqual([]);
    expect(held.size).toBe(0);
  });

  it('opens the entry its address names', async () => {
    at('/rules?v=index&e=fear');
    expect(await screen.findByRole('region', { name: 'FAQ on Fear' })).toBeTruthy();
  });

  it('starts with the general rules, unless the address names an entry', async () => {
    at('/rules?v=index');
    await screen.findByRole('region', { name: 'H' });
    expect(screen.getByRole('button', { name: 'Rules' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('region', { name: 'N' })).toBeNull();
    cleanup();
    at('/rules?v=index&e=necromancy');
    expect(await screen.findByRole('region', { name: 'N' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('filters by the kind of entry', async () => {
    const user = userEvent.setup();
    at('/rules?v=index');
    await screen.findByRole('region', { name: 'H' });
    await user.click(screen.getByRole('button', { name: 'Magic' }));
    expect(within(screen.getByRole('region', { name: 'N' })).getByText('Necromancy')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'H' })).toBeNull();
  });
});
