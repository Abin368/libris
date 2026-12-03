-- CreateTable
CREATE TABLE "book_reviews" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "review_text" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "book_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "book_reviews_user_id_book_id_key" ON "book_reviews"("user_id", "book_id");

-- CreateIndex
CREATE INDEX "book_reviews_book_id_created_at_idx" ON "book_reviews"("book_id", "created_at");

-- CreateIndex
CREATE INDEX "book_reviews_user_id_updated_at_idx" ON "book_reviews"("user_id", "updated_at");

-- Hand-written CHECK: Prisma cannot express rating bounds in the schema.
ALTER TABLE "book_reviews"
  ADD CONSTRAINT "book_reviews_rating_range"
  CHECK ("rating" >= 1 AND "rating" <= 5);
