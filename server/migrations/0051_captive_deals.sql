-- What becomes of a warrior taken captive in a battle (Serious Injuries, 61):
-- kept once, with the battle, for both warbands. Who is held is read from
-- his own warband's save and who holds him from the protocol; stored is only
-- what neither says – what his captors ask or did, and the answer.
--
-- warband_id, uid, name: the captive and his warband. captor_id: the warband
-- that holds him. kind: ransom and exchange are offers his player accepts or
-- rejects; sold, zombie and sacrificed need nobody's yes and are accepted
-- from the start. gold: the ransom, or what the slavers paid (D6 x 5).
-- swap_*: exchange only, the captors' own man held by the captive's warband,
-- and the battle he was taken in. gear: what the captors keep of him (JSON,
-- pieces as in a stash), read from his save when he was sold or killed.
-- status replaced: an offer another one took the place of. The id comes from
-- the device, so sending twice is one row.
CREATE TABLE captive_deals (
  id              TEXT PRIMARY KEY,
  campaign_id     TEXT NOT NULL REFERENCES campaigns (id),
  battle_id       TEXT NOT NULL REFERENCES battles (id),
  warband_id      TEXT NOT NULL REFERENCES warbands (id),
  uid             INTEGER NOT NULL,
  name            TEXT NOT NULL,
  captor_id       TEXT NOT NULL REFERENCES warbands (id),
  kind            TEXT NOT NULL CHECK (kind IN ('ransom', 'exchange', 'sold', 'zombie', 'sacrificed')),
  gold            INTEGER NOT NULL DEFAULT 0,
  swap_battle_id  TEXT REFERENCES battles (id),
  swap_uid        INTEGER,
  swap_name       TEXT,
  gear            TEXT NOT NULL DEFAULT '[]',
  status          TEXT NOT NULL CHECK (status IN ('open', 'accepted', 'rejected', 'replaced')),
  author_id       TEXT NOT NULL REFERENCES users (id),
  created_at      TEXT NOT NULL,
  decided_by      TEXT REFERENCES users (id),
  decided_at      TEXT
) STRICT;
CREATE INDEX captive_deals_campaign ON captive_deals (campaign_id, status);
-- one offer at a time, and one end
CREATE UNIQUE INDEX captive_deals_open ON captive_deals (battle_id, warband_id, uid) WHERE status = 'open';
CREATE UNIQUE INDEX captive_deals_done ON captive_deals (battle_id, warband_id, uid) WHERE status = 'accepted';
