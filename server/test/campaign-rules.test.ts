/* A campaign's house rules and what its overview shows of each warband
   (phase 4a4; concept.md 4.4): a leader sets the rules for every warband;
   every member sees whose own rules differ and which districts it holds –
   the mechanics open to all (ADR 0002). */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { startAccounts } from './accounts-helpers.ts';

const SAVE = JSON.parse(
  readFileSync(new URL('../../app/e2e/fixtures/silver-caravan.json', import.meta.url), 'utf8'),
) as Record<string, unknown> & { campaign: Record<string, unknown> };

async function world() {
  const s = await startAccounts();
  const u = { anna: await s.user('anna', { totp: true }), kai: await s.user('kai'), vic: await s.user('vic') };
  const as = (x: { session: () => string }) => {
    const token = x.session();
    return (method: 'GET' | 'PUT' | 'POST', url: string, body?: unknown) =>
      s.call({ method, url: `/api/v1${url}`, body: body ?? (method === 'GET' ? undefined : {}), token });
  };
  const anna = as(u.anna),
    kai = as(u.kai),
    vic = as(u.vic);
  const id = (
    (await anna('POST', '/campaigns', { name: 'The Hel Fenn Campaign' })).json() as { campaign: { id: string } }
  ).campaign.id;
  await anna('PUT', `/campaigns/${id}/members/${u.kai.id}`, { role: 'player' });
  await anna('PUT', `/campaigns/${id}/members/${u.vic.id}`, { role: 'viewer' });
  return { s, id, anna, kai, vic };
}

type View = {
  campaign: { houseRules: Record<string, unknown> };
  enrolments: {
    warbandId: string;
    subtype?: string | null;
    houseDiffers: string[];
    districts: { id: string; name: string; hold: string }[];
  }[];
};

describe('the campaign’s house rules', () => {
  it('a leader sets them for every warband; players and viewers read them; nonsense is refused', async () => {
    const { s, id, anna, kai, vic } = await world();
    const v = (
      await anna('PUT', `/campaigns/${id}/house-rules`, {
        rules: { freeDagger: true, priceArmour: 80, showRarity: true, notes: 'Daggers are on the house.' },
      })
    ).json() as View;
    expect(v.campaign.houseRules).toMatchObject({
      freeDagger: true,
      priceArmour: 80,
      showRarity: false,
      notes: 'Daggers are on the house.',
      priceAll: 100,
    });
    for (const who of [kai, vic])
      expect(((await who('GET', `/campaigns/${id}`)).json() as View).campaign.houseRules).toMatchObject({
        freeDagger: true,
      });
    expect((await kai('PUT', `/campaigns/${id}/house-rules`, { rules: {} })).statusCode).toBe(403);
    for (const rules of [
      { priceAll: 300 },
      { flying: true },
      { hsGrades: { '3z': false } },
      { notes: 'x'.repeat(2001) },
    ]) {
      expect((await anna('PUT', `/campaigns/${id}/house-rules`, { rules })).statusCode).toBe(400);
    }
    // logged with what changed; setting the same again logs nothing
    await anna('PUT', `/campaigns/${id}/house-rules`, {
      rules: { freeDagger: true, priceArmour: 80, notes: 'Daggers are on the house.' },
    });
    expect(s.db.prepare("SELECT payload FROM audit_log WHERE action = 'campaign.house_rules'").all()).toEqual([
      { payload: JSON.stringify({ changed: ['priceArmour', 'freeDagger'], notes: true }) },
    ]);
  });

  it('the choices about a Hero who sat a battle out are kept when the rules sent do not name them', async () => {
    const { id, anna } = await world();
    const set = async (rules: Record<string, unknown>) =>
      ((await anna('PUT', `/campaigns/${id}/house-rules`, { rules })).json() as View).campaign.houseRules;
    expect(await set({ satOutExplores: true, satOutNoSearch: true })).toMatchObject({
      satOutExplores: true,
      satOutNoSearch: true,
    });
    // an app from before them sends the rules without them
    expect(await set({ freeDagger: true })).toMatchObject({ satOutExplores: true, satOutNoSearch: true });
    expect(await set({ satOutExplores: false })).toMatchObject({ satOutExplores: false, satOutNoSearch: true });
  });

  /* #36: the starting gold in three forms. */
  it('a leader may set the starting gold as an extra or as a percentage; a figure out of reach is refused', async () => {
    const { id, anna, kai } = await world();
    const v = (await anna('PUT', `/campaigns/${id}/house-rules`, { rules: { startGoldPct: 20 } })).json() as View;
    expect(v.campaign.houseRules).toMatchObject({ startGoldPct: 20, startGoldPlus: '', startGold: '' });
    expect(((await kai('GET', `/campaigns/${id}`)).json() as View).campaign.houseRules).toMatchObject({
      startGoldPct: 20,
    });
    expect(
      ((await anna('PUT', `/campaigns/${id}/house-rules`, { rules: { startGoldPlus: 100 } })).json() as View).campaign
        .houseRules,
    ).toMatchObject({ startGoldPlus: 100, startGoldPct: '' });
    for (const rules of [{ startGoldPct: 600 }, { startGoldPlus: -5 }, { startGoldPct: 1.5 }])
      expect((await anna('PUT', `/campaigns/${id}/house-rules`, { rules })).statusCode).toBe(400);
  });

  it('every member sees whose rules differ and which districts a warband holds', async () => {
    const { id, anna, kai, vic } = await world();
    await anna('PUT', `/campaigns/${id}/house-rules`, { rules: { freeDagger: true } });
    const own = randomUUID(),
      other = randomUUID();
    const e1 = (
      await kai('POST', `/campaigns/${id}/enrolments`, { warbandId: own, data: { ...SAVE, name: 'As written' } })
    ).json() as { enrolmentId: string };
    const e2 = (
      await kai('POST', `/campaigns/${id}/enrolments`, {
        warbandId: other,
        data: {
          ...SAVE,
          name: 'Held to the campaign',
          house: { freeDagger: true, showRarity: true },
          campaign: { ...SAVE.campaign, districts: { artisanquarter: 'foothold', richquarter: 'none' } },
        },
      })
    ).json() as { enrolmentId: string };
    for (const e of [e1, e2]) await anna('POST', `/campaigns/${id}/enrolments/${e.enrolmentId}/confirm`);
    const v = (await vic('GET', `/campaigns/${id}`)).json() as View;
    expect(v.enrolments.map((e) => [e.houseDiffers, e.districts.map((d) => [d.id, d.hold])])).toEqual([
      [['freeDagger'], []],
      // the only one there, so it controls the district (the map's rule, server/test/map.test.ts)
      [[], [['artisanquarter', 'control']]],
    ]);
    expect(v.enrolments[1]!.districts[0]!.name).toMatch(/Artisan/);
    // the player takes the campaign's rules into a new version: no longer marked
    await kai('POST', `/warbands/${own}/versions`, {
      baseRev: 1,
      data: { ...SAVE, name: 'As written', house: { freeDagger: true } },
    });
    expect(((await anna('GET', `/campaigns/${id}`)).json() as View).enrolments[0]!.houseDiffers).toEqual([]);
  });

  /* the crest of a Mercenaries warband is the one of its city: the list needs the subtype, read from the newest version */
  it('names the subtype of each warband, from its newest version (it picks the crest)', async () => {
    const { id, anna, kai } = await world();
    const a = randomUUID(),
      b = randomUUID();
    const e1 = (
      await kai('POST', `/campaigns/${id}/enrolments`, {
        warbandId: a,
        data: { ...SAVE, name: 'Of the city', subtype: 'midd' },
      })
    ).json() as { enrolmentId: string };
    const e2 = (
      await kai('POST', `/campaigns/${id}/enrolments`, {
        warbandId: b,
        data: { ...SAVE, name: 'Of none', subtype: null },
      })
    ).json() as { enrolmentId: string };
    for (const e of [e1, e2]) await anna('POST', `/campaigns/${id}/enrolments/${e.enrolmentId}/confirm`);
    expect(((await anna('GET', `/campaigns/${id}`)).json() as View).enrolments.map((e) => e.subtype)).toEqual([
      'midd',
      null,
    ]);
    await kai('POST', `/warbands/${a}/versions`, {
      baseRev: 1,
      data: { ...SAVE, name: 'Of the city', subtype: 'mari' },
    });
    expect(((await anna('GET', `/campaigns/${id}`)).json() as View).enrolments[0]!.subtype).toBe('mari');
  });
});
