CREATE TABLE "provider_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(32) NOT NULL,
	"label" varchar(100) NOT NULL,
	"base_url" text,
	"auth_type" varchar(16) DEFAULT 'none' NOT NULL,
	"selected_model" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "provider_connections_one_default" ON "provider_connections" USING btree ("is_default") WHERE "provider_connections"."is_default";