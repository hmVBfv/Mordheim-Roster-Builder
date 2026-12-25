import { describe, expect, it } from 'vitest';
import { navItems } from './nav.ts';

describe('navigation', () => {
  it('the campaign app has five places for a reader who is not signed in, Notes only inside a campaign (docs/ui.md §2)', () => {
    expect(navItems('campaign').map((i) => i.label)).toEqual(['Home', 'Warbands', 'Campaign', 'Rules', 'Account']);
  });
  it('whoever is signed in has a Library before the account (ADR 0023); the Quick Build has none', () => {
    expect(navItems('campaign', false, true).map((i) => i.label)).toEqual([
      'Home',
      'Warbands',
      'Campaign',
      'Library',
      'Rules',
      'Account',
    ]);
    expect(navItems('campaign', false, true).find((i) => i.label === 'Library')).toMatchObject({
      to: '/library',
      section: 'library',
    });
    expect(navItems('quickbuild', false, true).map((i) => i.label)).toEqual(['Home', 'Warbands', 'Rules', 'Settings']);
  });
  it('the admin has a place of their own, Admin, before the account', () => {
    expect(navItems('campaign', true).map((i) => i.label)).toEqual([
      'Home',
      'Warbands',
      'Campaign',
      'Rules',
      'Admin',
      'Account',
    ]);
    expect(navItems('campaign', true, true).map((i) => i.label)).toEqual([
      'Home',
      'Warbands',
      'Campaign',
      'Library',
      'Rules',
      'Admin',
      'Account',
    ]);
    expect(navItems('campaign', true).find((i) => i.label === 'Admin')).toMatchObject({
      to: '/admin',
      section: 'admin',
    });
    expect(navItems('quickbuild', true).map((i) => i.label)).toEqual(['Home', 'Warbands', 'Rules', 'Settings']);
  });
  it('the Rules are a place of their own, without an account too (review of 25.12.2026, finding B9)', () => {
    expect(navItems('campaign').find((i) => i.label === 'Rules')).toMatchObject({ to: '/rules', section: 'rules' });
    expect(navItems('quickbuild').find((i) => i.label === 'Rules')).toMatchObject({ to: '/rules', section: 'rules' });
  });
  it('the Quick Build has no campaign', () => {
    expect(navItems('quickbuild').map((i) => i.label)).toEqual(['Home', 'Warbands', 'Rules', 'Settings']);
  });
});
