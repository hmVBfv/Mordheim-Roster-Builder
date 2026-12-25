/* The navigation of each flavour (docs/ui.md §2). The Quick Build has no
   campaign: only its own warbands, the rules and the settings. The last entry is the
   account in the campaign app – a person, not three dots, which read as a
   menu or settings (Rob, 19.10.2026) – and the settings in the Quick Build,
   which has no account. The address is /account (/settings in the Quick Build). */
import type { ReactElement } from 'react';
import { FLAVOUR, type Flavour } from '../flavour.ts';
import { ACCOUNT, HOME, RULES } from './paths.ts';
import { BannerIcon, BookIcon, GearIcon, HomeIcon, MapIcon, PersonIcon, ScrollIcon, ShieldIcon } from '../ui/icons.tsx';

export type Section = 'home' | 'warbands' | 'campaign' | 'library' | 'rules' | 'admin' | 'account';
export interface NavItem {
  to: string;
  label: string;
  icon: () => ReactElement;
  section: Section;
}

/** What the last entry is called: the page's own heading says the same. */
export const accountLabel = (flavour: Flavour = FLAVOUR) => (flavour === 'campaign' ? 'Account' : 'Settings');

/** `admin`: the signed-in admin gets a place of their own before the account (Rob, 20.10.2026); nobody else. `library`: whoever is signed in has a Library, kept with the account (ADR 0023). */
export function navItems(flavour: Flavour = FLAVOUR, admin = false, library = false): NavItem[] {
  const items: NavItem[] = [
    { to: HOME, label: 'Home', icon: HomeIcon, section: 'home' },
    { to: '/warbands', label: 'Warbands', icon: BannerIcon, section: 'warbands' },
  ];
  if (flavour === 'campaign') {
    // Notes belong to a campaign: they are one of its sections (campaign/tabs.ts), not a place of their own (Rob, 20.10.2026)
    items.push({ to: '/campaign', label: 'Campaign', icon: MapIcon, section: 'campaign' });
    if (library) items.push({ to: '/library', label: 'Library', icon: BookIcon, section: 'library' });
  }
  // the rulebook is read by everybody, signed in or not: a place of its own (review of 25.12.2026, finding B9)
  items.push({ to: RULES, label: 'Rules', icon: ScrollIcon, section: 'rules' });
  if (flavour === 'campaign') {
    if (admin) items.push({ to: '/admin', label: 'Admin', icon: ShieldIcon, section: 'admin' });
  }
  items.push({
    to: ACCOUNT,
    label: accountLabel(flavour),
    icon: flavour === 'campaign' ? PersonIcon : GearIcon,
    section: 'account',
  });
  return items;
}
