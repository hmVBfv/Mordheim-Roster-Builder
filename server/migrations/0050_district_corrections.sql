-- The campaign's map: who holds which district is worked out from the closed
-- battles (core mapRules.ts) and stored nowhere. What is stored is what no
-- battle says: a foothold the leaders gave or took by hand, and what a
-- player suggests to them.
--
-- status: open (a player's suggestion), accepted (it counts on the map, from
-- decided_at on), rejected. A leader's own correction is accepted from the
-- start. foothold: 1 gives it to the warband, 0 takes it. author_id is empty
-- for what the app itself carried over (map_since below). round: the
-- campaign's round when it was made or decided – the last battle before it.
-- warband_name: as in battle_participants (migration 46), written when the
-- warband leaves. The id comes from the device, so sending twice is one row.
CREATE TABLE district_corrections (
  id            TEXT PRIMARY KEY,
  campaign_id   TEXT NOT NULL REFERENCES campaigns (id),
  district      TEXT NOT NULL,
  warband_id    TEXT NOT NULL REFERENCES warbands (id),
  warband_name  TEXT,
  foothold      INTEGER NOT NULL CHECK (foothold IN (0, 1)),
  reason        TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('open', 'accepted', 'rejected')),
  round         INTEGER NOT NULL,
  author_id     TEXT REFERENCES users (id),
  created_at    TEXT NOT NULL,
  decided_by    TEXT REFERENCES users (id),
  decided_at    TEXT
) STRICT;
CREATE INDEX district_corrections_campaign ON district_corrections (campaign_id, status);

-- When the map's two switches changed (the reach rule, the districts'
-- benefits), for the timeline: the rules themselves stay in
-- campaigns.house_rules.
CREATE TABLE map_switches (
  id           TEXT PRIMARY KEY,
  campaign_id  TEXT NOT NULL REFERENCES campaigns (id),
  key          TEXT NOT NULL CHECK (key IN ('mapReach', 'districtBenefits')),
  is_on        INTEGER NOT NULL CHECK (is_on IN (0, 1)),
  round        INTEGER NOT NULL,
  changed_by   TEXT NOT NULL REFERENCES users (id),
  changed_at   TEXT NOT NULL
) STRICT;
CREATE INDEX map_switches_campaign ON map_switches (campaign_id);

-- Since when this campaign's map is worked out here. Empty: a campaign from
-- before it – on its next reading the footholds its warbands' files hold and
-- no battle explains become corrections ("carried over"), once.
ALTER TABLE campaigns ADD COLUMN map_since TEXT;
