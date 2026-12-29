CREATE TABLE "lesson_boards" (
	"board_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"topic_id" integer NOT NULL,
	"format" integer DEFAULT 1 NOT NULL,
	"passage" jsonb NOT NULL,
	"kind" varchar(16) NOT NULL,
	"confusion" text DEFAULT '' NOT NULL,
	"board" jsonb NOT NULL,
	"learner_items" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"progress" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"step" varchar(16) DEFAULT 'board' NOT NULL,
	"card_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lesson_boards" ADD CONSTRAINT "lesson_boards_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_boards" ADD CONSTRAINT "lesson_boards_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_boards_lesson_idx" ON "lesson_boards" USING btree ("user_id","topic_id");