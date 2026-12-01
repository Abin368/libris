-- CreateEnum
CREATE TYPE "book_provider" AS ENUM ('GOOGLE_BOOKS');

-- CreateTable
CREATE TABLE "books" (
    "id" UUID NOT NULL,
    "provider" "book_provider" NOT NULL,
    "provider_volume_id" TEXT NOT NULL,
    "isbn_10" VARCHAR(10),
    "isbn_13" VARCHAR(13),
    "title" TEXT NOT NULL,
    "authors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "description" TEXT,
    "publisher" TEXT,
    "published_date" TEXT,
    "page_count" INTEGER,
    "categories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "language" VARCHAR(16),
    "cover_image_url" VARCHAR(2048),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "books_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "books_provider_provider_volume_id_key" ON "books"("provider", "provider_volume_id");

-- CreateIndex
CREATE INDEX "books_title_idx" ON "books"("title");

-- CreateIndex
CREATE INDEX "books_language_idx" ON "books"("language");

-- CreateIndex
CREATE INDEX "books_authors_idx" ON "books" USING GIN ("authors");

-- CreateIndex
CREATE INDEX "books_categories_idx" ON "books" USING GIN ("categories");

-- Hand-written: Prisma cannot express partial unique indexes in the schema.
-- A given ISBN-10 / ISBN-13 may appear at most once when present; nulls are allowed
-- many times (unknown / not supplied by the provider).
CREATE UNIQUE INDEX "books_isbn_10_key" ON "books" ("isbn_10") WHERE "isbn_10" IS NOT NULL;
CREATE UNIQUE INDEX "books_isbn_13_key" ON "books" ("isbn_13") WHERE "isbn_13" IS NOT NULL;
