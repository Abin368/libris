-- Additive: existing profiles receive an empty preferred_genres array.
ALTER TABLE "user_profiles"
ADD COLUMN "preferred_genres" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
