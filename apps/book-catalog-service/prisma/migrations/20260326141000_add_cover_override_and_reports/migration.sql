-- AlterTable
ALTER TABLE "books" ADD COLUMN "cover_override_url" VARCHAR(2048);

-- CreateEnum
CREATE TYPE "cover_issue_type" AS ENUM ('MISSING', 'INCORRECT', 'WRONG_EDITION', 'OTHER');

-- CreateEnum
CREATE TYPE "cover_issue_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "cover_issue_reports" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "issue_type" "cover_issue_type" NOT NULL,
    "status" "cover_issue_status" NOT NULL DEFAULT 'PENDING',
    "description" VARCHAR(2000),
    "suggested_image_url" VARCHAR(2048),
    "reviewed_at" TIMESTAMPTZ(3),
    "reviewed_by_user_id" UUID,
    "review_note" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cover_issue_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cover_issue_reports_status_created_at_idx" ON "cover_issue_reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "cover_issue_reports_book_id_status_idx" ON "cover_issue_reports"("book_id", "status");

-- CreateIndex
CREATE INDEX "cover_issue_reports_reporter_user_id_created_at_idx" ON "cover_issue_reports"("reporter_user_id", "created_at");

-- CreateIndex
CREATE INDEX "cover_issue_reports_issue_type_status_idx" ON "cover_issue_reports"("issue_type", "status");

-- AddForeignKey
ALTER TABLE "cover_issue_reports" ADD CONSTRAINT "cover_issue_reports_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express partial unique indexes in the schema.
-- At most one PENDING report per (book, reporter).
CREATE UNIQUE INDEX "cover_issue_reports_book_reporter_pending_key"
  ON "cover_issue_reports" ("book_id", "reporter_user_id")
  WHERE "status" = 'PENDING';
