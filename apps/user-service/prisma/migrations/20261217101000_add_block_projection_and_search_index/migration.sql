-- Additive M2: local block projection and display-name prefix search support.
-- Do NOT apply until the project owner has reviewed this SQL.
-- Existing user_profiles, outbox, and registration rows are unchanged.

-- CreateTable
CREATE TABLE "user_block_edges" (
    "id" UUID NOT NULL,
    "blocker_id" UUID NOT NULL,
    "blocked_id" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "last_event_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_block_edges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_block_events" (
    "event_id" UUID NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_block_events_pkey" PRIMARY KEY ("event_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_block_edges_blocker_id_blocked_id_key"
  ON "user_block_edges"("blocker_id", "blocked_id");

-- CreateIndex
CREATE INDEX "user_block_edges_blocker_id_active_idx"
  ON "user_block_edges"("blocker_id", "active");

-- CreateIndex
CREATE INDEX "user_block_edges_blocked_id_active_idx"
  ON "user_block_edges"("blocked_id", "active");

-- Hand-written: users cannot block themselves.
ALTER TABLE "user_block_edges"
  ADD CONSTRAINT "user_block_edges_no_self_block"
  CHECK ("blocker_id" <> "blocked_id");

-- Case-insensitive display-name prefix search. Partial: only named profiles.
-- lower() returns text, so the matching operator class is text_pattern_ops.
CREATE INDEX "user_profiles_display_name_lower_prefix_idx"
  ON "user_profiles" (lower("display_name") text_pattern_ops)
  WHERE "display_name" IS NOT NULL;
