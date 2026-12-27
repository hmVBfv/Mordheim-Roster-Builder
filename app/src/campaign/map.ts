/* Who holds which district (phase 4a4), worked out from the campaign's overview. Kept apart from the screen, so the AI pack reads it too. */
import type { CampaignView, Enrolment } from './api.ts';

/** What a warband has of the districts: what it controls (nobody else stands there) and where it has a foothold beside others,
    as one line ("controls Market Square · foothold at The Cemetery"); '' where it has nothing. */
export function holdingsText(view: CampaignView, e: Enrolment): string {
  const others = view.enrolments.filter((x) => x.id !== e.id && x.status === 'active');
  const shared = (id: string) => others.some((x) => (x.districts ?? []).some((d) => d.id === id));
  const mine = e.districts ?? [];
  const names = (list: typeof mine) => list.map((d) => d.name).join(', ');
  const control = mine.filter((d) => !shared(d.id));
  const foothold = mine.filter((d) => shared(d.id));
  return [control.length ? `controls ${names(control)}` : '', foothold.length ? `foothold at ${names(foothold)}` : '']
    .filter(Boolean)
    .join(' · ');
}

/** Who holds which district (phase 4a4): a sole foothold is control, as the Roster Builder's campaign file worked it out. */
export function campaignMap(
  view: CampaignView,
): { id: string; name: string; holders: string[]; crests: { wb: string; subtype: string | null }[] }[] {
  const by = new Map<
    string,
    { id: string; name: string; holders: string[]; crests: { wb: string; subtype: string | null }[] }
  >();
  for (const e of view.enrolments.filter((x) => x.status === 'active')) {
    for (const d of e.districts ?? []) {
      const cur = by.get(d.id) ?? { id: d.id, name: d.name, holders: [], crests: [] };
      cur.holders.push(e.name || e.wbName);
      cur.crests.push({ wb: e.wbType, subtype: e.subtype ?? null });
      by.set(d.id, cur);
    }
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}
