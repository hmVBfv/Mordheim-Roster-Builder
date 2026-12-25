/* The Rules page: the rulebook chapters word for word, with a search over all of them. */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/App.tsx';
import { loadScreens, SCREENS_MS } from '../test/screens.ts';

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
afterEach(() => cleanup());

describe('the rules page', () => {
  it('opens on the first chapter and lists all eight', async () => {
    at('/rules');
    expect(await screen.findByRole('heading', { level: 1, name: 'Rules' })).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 2, name: 'Characteristics' })).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Chapters' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual([
      'Characteristics',
      'The Turn',
      'Movement',
      'Shooting',
      'Close Combat',
      'Wounds and Injuries',
      'Recovery',
      'Leadership and Psychology',
    ]);
    // the source is named, with a link to the original page
    expect(screen.getByRole('link', { name: /mordheimer\.net/ }).getAttribute('href')).toBe(
      'https://mordheimer.net/docs/rules/characteristics',
    );
  });

  it('another chapter by its address', async () => {
    at('/rules?c=movement');
    expect(await screen.findByRole('heading', { level: 2, name: 'Movement' })).toBeTruthy();
  });

  it('only the open chapter is the current one for a screen reader, and none while searching', async () => {
    const user = userEvent.setup();
    at('/rules?c=movement');
    await screen.findByRole('heading', { level: 2, name: 'Movement' });
    const current = () =>
      within(screen.getByRole('navigation', { name: 'Chapters' }))
        .getAllByRole('link')
        .filter((a) => a.hasAttribute('aria-current'))
        .map((a) => a.textContent);
    expect(current()).toEqual(['Movement']);
    await user.type(screen.getByRole('searchbox', { name: 'Search the rules' }), 'hide');
    await screen.findByRole('region', { name: 'Search results' });
    expect(current()).toEqual([]);
  });

  it('a search finds hiding by hide, across the chapters', async () => {
    const user = userEvent.setup();
    at('/rules');
    await user.type(await screen.findByRole('searchbox', { name: 'Search the rules' }), 'hide');
    const results = await screen.findByRole('region', { name: 'Search results' });
    expect(within(results).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(within(results).getAllByText(/hid/i, { selector: 'mark' }).length).toBeGreaterThan(0);
  });

  /* Finding B9 (25.12.2026): a place of their own in the navigation, without an account too; the Library's old address leads there. */
  it("are a page of their own with its place in the navigation, and the Library's old address leads there", async () => {
    at('/library/rules?c=movement');
    expect(await screen.findByRole('heading', { level: 2, name: 'Movement' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Rules' })).toBeTruthy();
    expect(
      within(screen.getByRole('navigation', { name: 'Main' }))
        .getByRole('link', { name: 'Rules' })
        .getAttribute('aria-current'),
    ).toBe('page');
    // the navigation is the way: no second way back on the page
    expect(within(screen.getByRole('main')).queryByRole('link', { name: /Account|Settings/ })).toBeNull();
  });

  it('keep the chapter links on the page', async () => {
    at('/rules');
    const nav = await screen.findByRole('navigation', { name: 'Chapters' });
    expect(within(nav).getByRole('link', { name: 'Movement' }).getAttribute('href')).toBe('/rules?c=movement');
  });
});
