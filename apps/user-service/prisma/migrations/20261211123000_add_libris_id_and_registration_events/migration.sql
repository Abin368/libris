-- Stage 1 (additive, safe for existing rows):
--   * nullable unique libris_id (multiple NULLs allowed in PostgreSQL)
--   * processed_registration_events for UserRegistered.v1 idempotency
-- Do NOT apply until reviewed. Do NOT run Stage 2 until backfill assigns every
-- existing profile a libris_id and verification confirms zero NULLs.

-- AlterTable
ALTER TABLE "user_profiles" ADD COLUMN "libris_id" VARCHAR(8);

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_libris_id_key" ON "user_profiles"("libris_id");

-- Hand-written: Crockford Base32 alphabet + length when present
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_libris_id_format_check" CHECK (
    "libris_id" IS NULL
    OR (
        char_length("libris_id") = 8
        AND "libris_id" ~ '^[0-9A-HJKMNP-TV-Z]{8}$'
    )
);

-- CreateTable
CREATE TABLE "processed_registration_events" (
    "event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_registration_events_pkey" PRIMARY KEY ("event_id")
);

-- CreateIndex
CREATE INDEX "processed_registration_events_user_id_idx" ON "processed_registration_events"("user_id");
