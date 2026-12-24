-- A removed Library entry keeps no content: it is sent along as a tombstone, and only its id and number matter.
UPDATE library_items SET body = '{}' WHERE deleted_at IS NOT NULL;
