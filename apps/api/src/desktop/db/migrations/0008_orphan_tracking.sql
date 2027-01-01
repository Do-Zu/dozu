-- Deleting a flashcard or question used to leave its tracking row behind, so it stayed in the study schedule (#200).
DELETE FROM "item_spaced_repetition_tracking" AS "tracking"
WHERE ("tracking"."type" = 'flashcard' AND NOT EXISTS (
        SELECT 1 FROM "flashcards" WHERE "flashcards"."flashcard_id" = "tracking"."item_id"
    ))
    OR ("tracking"."type" = 'question' AND NOT EXISTS (
        SELECT 1 FROM "questions" WHERE "questions"."question_id" = "tracking"."item_id"
    ));
