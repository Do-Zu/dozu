ALTER TABLE "schedules" ADD COLUMN "type" varchar(50) DEFAULT 'flashcard' NOT NULL;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "priority" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "amount_item" integer DEFAULT 1 NOT NULL;