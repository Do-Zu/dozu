ALTER TABLE "anki_settings" ALTER COLUMN "maximum_interval" SET DEFAULT 365;--> statement-breakpoint
-- The old default let a card wait 100 years. Settings still on it take the new default, except where that
-- would fall below their minimum interval (interval_range_valid).
UPDATE "anki_settings" SET "maximum_interval" = 365 WHERE "maximum_interval" = 36500 AND "minimum_interval" <= 365;
