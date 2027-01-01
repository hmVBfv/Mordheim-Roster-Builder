-- What was played and who attacked. scenario_id names a released scenario of
-- the campaign; scenario_name is one of the rulebook or any other, by its
-- name alone, and empty while scenario_id names one. attacker_id: a warband
-- that fought the battle, or empty where nobody said.
ALTER TABLE battles ADD COLUMN scenario_name TEXT NOT NULL DEFAULT '';
ALTER TABLE battles ADD COLUMN attacker_id TEXT NOT NULL DEFAULT '';
