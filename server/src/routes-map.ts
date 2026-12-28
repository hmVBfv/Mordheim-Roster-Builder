/* The campaign's map by hand (docs/architecture.md "Endpunkte"): the leaders
   give and take footholds with a reason, the players suggest it to them.
   Reading is the campaign's own view (`map`, map.ts). Every route names its
   action and asks can() with the actor's role: outside the campaign it does
   not exist (404), a member without the right gets a 403. */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { campaignById, campaignView, roleIn, type CampaignRole, type CampaignRow } from './campaigns.ts';
import type { DB } from './db.ts';
import { correctMap, decideSuggestion, MAX_REASON, suggestCorrection, type MapChange, type MapWritten } from './map.ts';
import { can, type Action } from './policy.ts';

export interface MapDeps {
  db: DB | null;
  now: () => Date;
}

const UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
const params = {
  type: 'object',
  properties: { id: { type: 'string' }, cid: { type: 'string', pattern: UUID } },
  required: ['id', 'cid'],
};
const change = {
  params,
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['district', 'warbandId', 'foothold', 'reason'],
    properties: {
      district: { type: 'string', minLength: 1, maxLength: 64 },
      warbandId: { type: 'string', pattern: UUID },
      foothold: { type: 'boolean' },
      reason: { type: 'string', minLength: 1, maxLength: MAX_REASON },
    },
  },
};

export function registerMapRoutes(app: FastifyInstance, deps: MapDeps): void {
  const db = () => deps.db as DB;

  const target = (
    req: FastifyRequest,
    reply: FastifyReply,
    action: Action,
  ): { c: CampaignRow; role: CampaignRole } | null => {
    const c = campaignById(db(), (req.params as { id: string }).id);
    const role = c ? roleIn(db(), c.id, req.actor!.id) : null;
    if (!c || !role) {
      void reply.code(404).send({ error: 'not_found' });
      return null;
    }
    if (!can(req.actor, action, { role })) {
      void reply.code(403).send({ error: 'forbidden' });
      return null;
    }
    return { c, role };
  };
  const answer = (reply: FastifyReply, t: { c: CampaignRow; role: CampaignRole }, r: MapWritten) =>
    r.ok
      ? campaignView(db(), campaignById(db(), t.c.id) ?? t.c, t.role, deps.now())
      : reply.code(r.status).send({ error: r.error, ...(r.status === 404 ? {} : { problem: r.problem }) });
  const changeOf = (req: FastifyRequest): MapChange => {
    const b = req.body as Omit<MapChange, 'id' | 'by'>;
    return {
      ...b,
      id: cidOf(req),
      warbandId: b.warbandId.toLowerCase(),
      reason: b.reason.trim().replace(/\s+/g, ' '),
      by: req.actor!.id,
    };
  };
  const cidOf = (req: FastifyRequest) => (req.params as { cid: string }).cid.toLowerCase();

  /** A leader gives a foothold to a warband or takes it away. */
  app.put(
    '/api/v1/campaigns/:id/map/corrections/:cid',
    { config: { action: 'map.correct' }, schema: change },
    async (req, reply) => {
      const t = target(req, reply, 'map.correct');
      if (!t) return reply;
      return answer(reply, t, correctMap(db(), t.c, changeOf(req), deps.now()));
    },
  );

  /** A player suggests one. */
  app.put(
    '/api/v1/campaigns/:id/map/suggestions/:cid',
    { config: { action: 'map.suggest' }, schema: change },
    async (req, reply) => {
      const t = target(req, reply, 'map.suggest');
      if (!t) return reply;
      return answer(reply, t, suggestCorrection(db(), t.c, changeOf(req), deps.now()));
    },
  );

  for (const [verb, accept] of [
    ['accept', true],
    ['reject', false],
  ] as const)
    app.post(
      `/api/v1/campaigns/:id/map/suggestions/:cid/${verb}`,
      { config: { action: 'map.correct' }, schema: { params } },
      async (req, reply) => {
        const t = target(req, reply, 'map.correct');
        if (!t) return reply;
        return answer(reply, t, decideSuggestion(db(), t.c, cidOf(req), accept, req.actor!.id, deps.now()));
      },
    );
}
