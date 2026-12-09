CREATE TABLE "generation_jobs" (
	"job_id" uuid PRIMARY KEY NOT NULL,
	"type" varchar(50) NOT NULL,
	"state" varchar(20) DEFAULT 'queued' NOT NULL,
	"result" jsonb,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "generation_jobs_state_valid" CHECK ("generation_jobs"."state" IN ('queued', 'running', 'succeeded', 'failed'))
);
