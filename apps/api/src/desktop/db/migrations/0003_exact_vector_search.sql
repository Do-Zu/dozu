DROP INDEX "embedding_vector_idx";--> statement-breakpoint
ALTER TABLE "embeddings" ADD COLUMN "embedded_text" text NOT NULL;