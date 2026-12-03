-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "recommendation_cache" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "context_key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recommendation_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "book_popularity_snapshots" (
    "book_id" UUID NOT NULL,
    "rating_count" INTEGER NOT NULL,
    "average_rating" DOUBLE PRECISION NOT NULL,
    "popularity_score" DOUBLE PRECISION NOT NULL,
    "sampled_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "book_popularity_snapshots_pkey" PRIMARY KEY ("book_id")
);

-- CreateIndex
CREATE INDEX "recommendation_cache_expires_at_idx" ON "recommendation_cache"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "recommendation_cache_user_id_kind_context_key_key" ON "recommendation_cache"("user_id", "kind", "context_key");

-- CreateIndex
CREATE INDEX "book_popularity_snapshots_popularity_score_idx" ON "book_popularity_snapshots"("popularity_score");