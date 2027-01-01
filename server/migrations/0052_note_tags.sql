-- What a note is about in one word, picked instead of typed ("Heroic deed",
-- "Blunder" …; NOTE_TAGS in server/src/notes.ts), and the warband whose voice
-- it speaks with. Both empty for a plain note and for every note written
-- before. No CHECK: the list grows, and the server checks what comes in.
ALTER TABLE notes ADD COLUMN tag TEXT NOT NULL DEFAULT '';
ALTER TABLE notes ADD COLUMN warband_id TEXT NOT NULL DEFAULT '';
