-- Add nullable column first, backfill any pre-existing sessions into isolated
-- single-session families (preserving existing sessions without data loss),
-- then enforce NOT NULL.
ALTER TABLE "refresh_sessions" ADD COLUMN "family_id" UUID;

UPDATE "refresh_sessions" SET "family_id" = "id" WHERE "family_id" IS NULL;

ALTER TABLE "refresh_sessions" ALTER COLUMN "family_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "refresh_sessions_family_id_idx" ON "refresh_sessions"("family_id");
