-- CreateTable: pending registration OTP challenges (user created only after verify).
CREATE TABLE "registration_challenges" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "otp_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "last_sent_at" TIMESTAMPTZ(3) NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "consumed_at" TIMESTAMPTZ(3),
    "request_ip_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "registration_challenges_email_created_at_idx" ON "registration_challenges"("email", "created_at");

-- CreateIndex
CREATE INDEX "registration_challenges_request_ip_hash_created_at_idx" ON "registration_challenges"("request_ip_hash", "created_at");

-- CreateIndex
CREATE INDEX "registration_challenges_expires_at_idx" ON "registration_challenges"("expires_at");
