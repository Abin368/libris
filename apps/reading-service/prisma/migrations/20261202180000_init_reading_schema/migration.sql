-- CreateEnum
CREATE TYPE "reading_status" AS ENUM ('WANT_TO_READ', 'CURRENTLY_READING', 'READ');

-- CreateTable
CREATE TABLE "library_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "status" "reading_status" NOT NULL DEFAULT 'WANT_TO_READ',
    "current_page" INTEGER NOT NULL DEFAULT 0,
    "total_pages_snapshot" INTEGER,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "library_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "library_entries_user_id_book_id_key" ON "library_entries"("user_id", "book_id");

-- CreateIndex
CREATE INDEX "library_entries_user_id_status_idx" ON "library_entries"("user_id", "status");

-- CreateIndex
CREATE INDEX "library_entries_user_id_updated_at_idx" ON "library_entries"("user_id", "updated_at");

-- Hand-written CHECKs: Prisma cannot express these in the schema.
ALTER TABLE "library_entries"
  ADD CONSTRAINT "library_entries_current_page_non_negative"
  CHECK ("current_page" >= 0);

ALTER TABLE "library_entries"
  ADD CONSTRAINT "library_entries_total_pages_snapshot_positive"
  CHECK ("total_pages_snapshot" IS NULL OR "total_pages_snapshot" > 0);

ALTER TABLE "library_entries"
  ADD CONSTRAINT "library_entries_current_page_within_snapshot"
  CHECK (
    "total_pages_snapshot" IS NULL
    OR "current_page" <= "total_pages_snapshot"
  );
