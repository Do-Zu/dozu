CREATE TYPE "public"."role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TYPE "public"."backlog_source" AS ENUM('first_half', 'second_half', 'manual', 'backlog_quiz');--> statement-breakpoint
CREATE TYPE "public"."backlog_status" AS ENUM('active', 'reserved', 'consumed');--> statement-breakpoint
CREATE TYPE "public"."item_status_type" AS ENUM('new', 'learning', 'review', 'relearning');--> statement-breakpoint
CREATE TYPE "public"."item_type_type" AS ENUM('flashcard', 'question');--> statement-breakpoint
CREATE TYPE "public"."reminder_status" AS ENUM('pending', 'accepted', 'declined');--> statement-breakpoint
CREATE TYPE "public"."content_type" AS ENUM('topic', 'quiz', 'flashcard');--> statement-breakpoint
CREATE TYPE "public"."progress_status" AS ENUM('not_started', 'in_progress', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "users" (
	"user_id" serial PRIMARY KEY NOT NULL,
	"username" varchar(50) NOT NULL,
	"email" varchar(100) NOT NULL,
	"password_hash" text,
	"full_name" varchar(100),
	"avatar_url" text DEFAULT 'https://res.cloudinary.com/dsvllb1am/image/upload/f_auto,q_auto/v1/default/tcd6nnm6lgn0jb3puton' NOT NULL,
	"role" "role" DEFAULT 'user' NOT NULL,
	"display_name" varchar(100),
	"bio" text,
	"location" varchar(100),
	"website" varchar(255),
	"hobbies_topic" text,
	"learning_goals" jsonb,
	"study_preferences" jsonb,
	"difficulty_level" varchar(20) DEFAULT 'beginner',
	"notification_settings" jsonb DEFAULT '{"dailyReminders":true,"weeklyReports":true,"achievementNotifications":true,"emailNotifications":true,"pushNotifications":true}'::jsonb,
	"privacy_settings" jsonb DEFAULT '{"showProfile":true,"showProgress":true,"showAchievements":true,"allowMessages":true}'::jsonb,
	"is_public" boolean DEFAULT true,
	"is_complete" boolean DEFAULT false,
	"preferences" jsonb,
	"free_time" jsonb,
	"busy_time" jsonb,
	"avg_study_duration" interval,
	"is_active" boolean DEFAULT true,
	"is_verified" boolean DEFAULT false,
	"is_new_user" boolean DEFAULT true,
	"has_completed_onboarding" boolean DEFAULT false,
	"current_streak" integer DEFAULT 0 NOT NULL,
	"longest_streak" integer DEFAULT 0 NOT NULL,
	"last_study_date" timestamp with time zone DEFAULT now(),
	"streak_freeze_used" boolean DEFAULT false,
	"streak_freeze_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"last_active_at" timestamp with time zone,
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "packages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" varchar(255) NOT NULL,
	"parent_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"topic_id" serial PRIMARY KEY NOT NULL,
	"package_id" integer,
	"user_id" integer NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"image_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "flashcards" (
	"flashcard_id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"node_id" text,
	"front" text NOT NULL,
	"back" text NOT NULL,
	"image_url" text,
	"is_star" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "flashcard_backlog_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"topic_id" integer NOT NULL,
	"flashcard_id" integer NOT NULL,
	"source" "backlog_source" NOT NULL,
	"status" "backlog_status" DEFAULT 'active' NOT NULL,
	"session_epoch" integer,
	"order_index" integer,
	"client_request_id" varchar(64),
	"created_at" timestamp with time zone DEFAULT now(),
	"reserved_at" timestamp with time zone,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "input_set" (
	"set_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"topic_id" integer,
	"title" varchar(255) NOT NULL,
	"description" varchar(255),
	"content_type" varchar(50),
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "embeddings" (
	"embedding_id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"embedding" vector(384) NOT NULL,
	"embedding_model" varchar(100) NOT NULL,
	"origin_content" jsonb NOT NULL,
	"content_type" varchar(50) NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"chunk_index" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "questions" (
	"question_id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"question_text" text DEFAULT '' NOT NULL,
	"choices" text[],
	"correct_index" integer,
	"question_type" text,
	"explain" text,
	"hint" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "quizzes" (
	"quiz_id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"name" text,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "question_in_quiz" (
	"quiz_id" integer NOT NULL,
	"question_id" integer NOT NULL,
	CONSTRAINT "question_in_quiz_quiz_id_question_id_pk" PRIMARY KEY("quiz_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "quiz_result" (
	"quiz_result_id" serial PRIMARY KEY NOT NULL,
	"quiz_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"correct_answers_count" integer,
	"questions_count" integer,
	"time_reviewed" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "question_result" (
	"quiz_id" integer NOT NULL,
	"question_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"correct" boolean NOT NULL,
	"user_answer_index" integer,
	"answered_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "question_result_quiz_id_question_id_user_id_pk" PRIMARY KEY("quiz_id","question_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "item_spaced_repetition_tracking" (
	"item_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"topic_id" integer NOT NULL,
	"type" "item_type_type" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"repetition_number" integer DEFAULT 0 NOT NULL,
	"easiness_factor" numeric(3, 2) DEFAULT '2.5' NOT NULL,
	"review_interval" integer DEFAULT 0 NOT NULL,
	"last_reviewed" timestamp with time zone,
	"next_review" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "item_status_type" DEFAULT 'new' NOT NULL,
	"step" integer,
	CONSTRAINT "item_spaced_repetition_tracking_item_id_user_id_type_pk" PRIMARY KEY("item_id","user_id","type")
);
--> statement-breakpoint
CREATE TABLE "task_progress" (
	"progress_id" serial PRIMARY KEY NOT NULL,
	"task_id" integer NOT NULL,
	"percent_complete" double precision,
	"completed" boolean DEFAULT false,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"percent_complete" double precision DEFAULT 0,
	"completed" boolean DEFAULT false,
	"rescheduled" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE "study_slots" (
	"study_slot_id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"title" varchar(255) NOT NULL,
	"estimated_time" interval,
	"priority" integer,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"percent_complete" real DEFAULT 0,
	"is_completed" boolean DEFAULT false,
	"deadline" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"task_id" integer NOT NULL,
	"original_schedule_id" integer,
	"new_schedule_id" integer,
	"new_suggested_time" timestamp with time zone NOT NULL,
	"overdue" boolean DEFAULT false,
	"status" "reminder_status" DEFAULT 'pending',
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "learning_methods" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"name" varchar(255) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "study_slots_learning_methods" (
	"id" serial PRIMARY KEY NOT NULL,
	"task_id" integer NOT NULL,
	"method_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "mindmaps" (
	"mindmap_id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"title" varchar(255) DEFAULT 'New mind map',
	"mindmap_data" jsonb,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "progress" (
	"progress_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"topic_id" integer NOT NULL,
	"content_type" "content_type" NOT NULL,
	"completion_percentage" integer DEFAULT 0 NOT NULL,
	"status" "progress_status" NOT NULL,
	"score" double precision,
	"metadata" jsonb,
	"last_interaction_at" timestamp with time zone DEFAULT now(),
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "daily_study_records" (
	"daily_study_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"date" date NOT NULL,
	"total_minutes" integer DEFAULT 0 NOT NULL,
	"sessions_count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "achievements" (
	"achievement_id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text NOT NULL,
	"icon" varchar(255),
	"points" integer DEFAULT 0 NOT NULL,
	"type" varchar(50) NOT NULL,
	"condition" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "point_transactions" (
	"transaction_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"points" integer NOT NULL,
	"type" varchar(50) NOT NULL,
	"description" text,
	"related_id" integer,
	"related_type" varchar(50),
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "points" (
	"points_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"total_points" integer DEFAULT 0 NOT NULL,
	"available_points" integer DEFAULT 0 NOT NULL,
	"lifetime_points" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "ux_points_user" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "streak_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"event_date" timestamp with time zone NOT NULL,
	"event_type" varchar(50) NOT NULL,
	"points_awarded" integer DEFAULT 0 NOT NULL,
	"streak_count" integer NOT NULL,
	"is_processed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "streak_events_user_id_event_date_unique" UNIQUE("user_id","event_date")
);
--> statement-breakpoint
CREATE TABLE "user_achievements" (
	"user_achievement_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"achievement_id" integer NOT NULL,
	"earned_at" timestamp with time zone DEFAULT now(),
	"progress" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ux_user_achievement" UNIQUE("user_id","achievement_id")
);
--> statement-breakpoint
CREATE TABLE "feynman_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"method" varchar(50) NOT NULL,
	"explanation_text" text DEFAULT '' NOT NULL,
	"explanation_html" text DEFAULT '' NOT NULL,
	"highlighted_words" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"questions" jsonb NOT NULL,
	"review" jsonb DEFAULT 'null'::jsonb,
	"step" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1,
	"saved_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anki_settings" (
	"anki_setting_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"name" varchar(255) NOT NULL,
	"learning_steps" integer[] DEFAULT '{1,10}' NOT NULL,
	"graduating_interval" integer DEFAULT 1 NOT NULL,
	"easy_interval" integer DEFAULT 4 NOT NULL,
	"relearning_steps" integer[] DEFAULT '{10}' NOT NULL,
	"minimum_interval" integer DEFAULT 1 NOT NULL,
	"maximum_interval" integer DEFAULT 36500 NOT NULL,
	"starting_ease" real DEFAULT 2.5 NOT NULL,
	"easy_bonus" real DEFAULT 1.3 NOT NULL,
	"interval_modifier" real DEFAULT 1 NOT NULL,
	"hard_interval" real DEFAULT 1.2 NOT NULL,
	"new_interval" real DEFAULT 0 NOT NULL,
	"new_cards_per_day" integer DEFAULT 20 NOT NULL,
	"maximum_reviews_per_day" integer DEFAULT 200 NOT NULL,
	CONSTRAINT "unique_setting_user" UNIQUE("anki_setting_id","user_id"),
	CONSTRAINT "graduating_interval_bounds" CHECK ("anki_settings"."graduating_interval" BETWEEN 1 AND 9999),
	CONSTRAINT "easy_interval_bounds" CHECK ("anki_settings"."easy_interval" BETWEEN 1 AND 9999),
	CONSTRAINT "minimum_interval_bounds" CHECK ("anki_settings"."minimum_interval" BETWEEN 1 AND 9999),
	CONSTRAINT "maximum_interval_bounds" CHECK ("anki_settings"."maximum_interval" BETWEEN 1 AND 36500),
	CONSTRAINT "starting_ease_bounds" CHECK ("anki_settings"."starting_ease" > 1.3 AND "anki_settings"."starting_ease" <= 5),
	CONSTRAINT "easy_bonus_bounds" CHECK ("anki_settings"."easy_bonus" BETWEEN 1 AND 5),
	CONSTRAINT "interval_modifier_bounds" CHECK ("anki_settings"."interval_modifier" BETWEEN 0.5 AND 2),
	CONSTRAINT "hard_interval_bounds" CHECK ("anki_settings"."hard_interval" BETWEEN 0.5 AND 1.3),
	CONSTRAINT "new_interval_bounds" CHECK ("anki_settings"."new_interval" BETWEEN 0 AND 1),
	CONSTRAINT "new_cards_per_day_bounds" CHECK ("anki_settings"."new_cards_per_day" BETWEEN 0 AND 9999),
	CONSTRAINT "maximum_reviews_per_day_bounds" CHECK ("anki_settings"."maximum_reviews_per_day" BETWEEN 0 AND 9999),
	CONSTRAINT "interval_range_valid" CHECK ("anki_settings"."maximum_interval" >= "anki_settings"."minimum_interval")
);
--> statement-breakpoint
CREATE TABLE "user_topic_settings" (
	"user_topic_setting_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"topic_id" integer NOT NULL,
	"setting_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"note_id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"topic_id" integer NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	CONSTRAINT "notes_user_id_topic_id_unique" UNIQUE("user_id","topic_id")
);
--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."packages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcard_backlog_items" ADD CONSTRAINT "flashcard_backlog_items_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcard_backlog_items" ADD CONSTRAINT "flashcard_backlog_items_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcard_backlog_items" ADD CONSTRAINT "flashcard_backlog_items_flashcard_id_flashcards_flashcard_id_fk" FOREIGN KEY ("flashcard_id") REFERENCES "public"."flashcards"("flashcard_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "input_set" ADD CONSTRAINT "input_set_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "input_set" ADD CONSTRAINT "input_set_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "embeddings" ADD CONSTRAINT "embeddings_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_in_quiz" ADD CONSTRAINT "question_in_quiz_quiz_id_quizzes_quiz_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("quiz_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_in_quiz" ADD CONSTRAINT "question_in_quiz_question_id_questions_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("question_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_result" ADD CONSTRAINT "quiz_result_quiz_id_quizzes_quiz_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("quiz_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_result" ADD CONSTRAINT "quiz_result_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_result" ADD CONSTRAINT "question_result_quiz_id_quizzes_quiz_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("quiz_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_result" ADD CONSTRAINT "question_result_question_id_questions_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("question_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_result" ADD CONSTRAINT "question_result_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_spaced_repetition_tracking" ADD CONSTRAINT "item_spaced_repetition_tracking_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_spaced_repetition_tracking" ADD CONSTRAINT "item_spaced_repetition_tracking_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_progress" ADD CONSTRAINT "task_progress_task_id_study_slots_study_slot_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."study_slots"("study_slot_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_slots" ADD CONSTRAINT "study_slots_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_task_id_study_slots_study_slot_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."study_slots"("study_slot_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_original_schedule_id_schedules_id_fk" FOREIGN KEY ("original_schedule_id") REFERENCES "public"."schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_new_schedule_id_schedules_id_fk" FOREIGN KEY ("new_schedule_id") REFERENCES "public"."schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_methods" ADD CONSTRAINT "learning_methods_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_slots_learning_methods" ADD CONSTRAINT "study_slots_learning_methods_task_id_study_slots_study_slot_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."study_slots"("study_slot_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_slots_learning_methods" ADD CONSTRAINT "study_slots_learning_methods_method_id_learning_methods_id_fk" FOREIGN KEY ("method_id") REFERENCES "public"."learning_methods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mindmaps" ADD CONSTRAINT "mindmaps_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress" ADD CONSTRAINT "progress_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress" ADD CONSTRAINT "progress_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_study_records" ADD CONSTRAINT "daily_study_records_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "points" ADD CONSTRAINT "points_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streak_events" ADD CONSTRAINT "streak_events_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_achievements" ADD CONSTRAINT "user_achievements_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_achievements" ADD CONSTRAINT "user_achievements_achievement_id_achievements_achievement_id_fk" FOREIGN KEY ("achievement_id") REFERENCES "public"."achievements"("achievement_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feynman_sessions" ADD CONSTRAINT "feynman_sessions_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anki_settings" ADD CONSTRAINT "anki_settings_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_topic_settings" ADD CONSTRAINT "user_topic_settings_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_topic_settings" ADD CONSTRAINT "user_topic_settings_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_topic_settings" ADD CONSTRAINT "user_topic_settings_setting_id_anki_settings_anki_setting_id_fk" FOREIGN KEY ("setting_id") REFERENCES "public"."anki_settings"("anki_setting_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_topic_settings" ADD CONSTRAINT "user_topic_settings_setting_id_user_id_anki_settings_anki_setting_id_user_id_fk" FOREIGN KEY ("setting_id","user_id") REFERENCES "public"."anki_settings"("anki_setting_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_topic_id_topics_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("topic_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_backlog_user_topic_flashcard" ON "flashcard_backlog_items" USING btree ("user_id","topic_id","flashcard_id");--> statement-breakpoint
CREATE INDEX "embedding_vector_idx" ON "embeddings" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "embeddings_topic_id_idx" ON "embeddings" USING btree ("topic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "unique_default_setting_per_user" ON "anki_settings" USING btree ("user_id") WHERE "anki_settings"."is_default" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "unique_user_topic" ON "user_topic_settings" USING btree ("user_id","topic_id");