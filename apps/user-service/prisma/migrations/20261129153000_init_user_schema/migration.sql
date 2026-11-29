-- CreateTable
CREATE TABLE "user_profiles" (
    "id" UUID NOT NULL,
    "display_name" VARCHAR(100),
    "bio" VARCHAR(500),
    "avatar_url" VARCHAR(2048),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- Hand-written: Prisma cannot express CHECK constraints in the schema.
-- A display name, when present, must contain something other than whitespace.
-- ("id" is the Auth Service's user ID: no foreign key, since it lives in another database.)
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_display_name_not_blank_check" CHECK ("display_name" IS NULL OR length(btrim("display_name")) > 0);
