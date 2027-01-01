ALTER TABLE "anki_settings" ALTER COLUMN "maximum_interval" SET DEFAULT 365;--> statement-breakpoint
-- The old default let a card wait 100 years. Settings still on it take the new default, except where that
-- would fall below their minimum interval (interval_range_valid).
UPDATE "anki_settings" SET "maximum_interval" = 365 WHERE "maximum_interval" = 36500 AND "minimum_interval" <= 365;--> statement-breakpoint
-- Ease used to be multiplied with no ceiling, up to the column's 9.99. Quiz questions use another scheduler.
UPDATE "item_spaced_repetition_tracking" SET "easiness_factor" = 5 WHERE "type" = 'flashcard' AND "easiness_factor" > 5;--> statement-breakpoint
-- Bring cards inside the maximum of the settings they follow: the lesson's, else the default ones. Only a card in
-- review is waiting on that interval; a learning or relearning card keeps its next step.
UPDATE "item_spaced_repetition_tracking" AS card
SET "review_interval" = allowed."days",
    "next_review" = CASE WHEN card."status" = 'review'
        THEN LEAST(card."next_review", COALESCE(card."last_reviewed", now()) + make_interval(days => allowed."days"))
        ELSE card."next_review" END
FROM (
    SELECT t."item_id", t."user_id", COALESCE(chosen."maximum_interval", fallback."maximum_interval", 365) AS "days"
    FROM "item_spaced_repetition_tracking" t
    LEFT JOIN "user_topic_settings" u ON u."user_id" = t."user_id" AND u."topic_id" = t."topic_id"
    LEFT JOIN "anki_settings" chosen ON chosen."anki_setting_id" = u."setting_id"
    LEFT JOIN "anki_settings" fallback ON fallback."user_id" = t."user_id" AND fallback."is_default"
    WHERE t."type" = 'flashcard'
) AS allowed
WHERE card."type" = 'flashcard' AND card."item_id" = allowed."item_id" AND card."user_id" = allowed."user_id"
    AND card."review_interval" > allowed."days";
