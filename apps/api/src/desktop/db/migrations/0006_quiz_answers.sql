ALTER TABLE "quizzes" ADD COLUMN "type" varchar;--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "client_key" text;--> statement-breakpoint
ALTER TABLE "quiz_result" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "question_result" ADD COLUMN "user_answer_text" text;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_client_key_unique" UNIQUE("client_key");--> statement-breakpoint
-- Every quiz result saved before this was saved whole, so it was finished when it was reviewed.
UPDATE "quiz_result" SET "finished_at" = coalesce("time_reviewed", now());