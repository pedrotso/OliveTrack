CREATE TABLE "auth_activation_challenge" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "purpose" "auth_challenge_purpose" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),

    CONSTRAINT "auth_activation_challenge_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auth_activation_challenge_token_hash_key" UNIQUE ("token_hash"),
    CONSTRAINT "auth_activation_challenge_token_hash_ck" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "auth_activation_challenge_expiry_ck" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "auth_activation_challenge_consumed_ck" CHECK ("consumed_at" IS NULL OR "consumed_at" >= "created_at")
);

ALTER TABLE "auth_activation_challenge"
    ADD CONSTRAINT "auth_activation_challenge_user_fk"
    FOREIGN KEY ("user_id") REFERENCES "app_user"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "auth_activation_challenge_expires_idx"
    ON "auth_activation_challenge"("expires_at");
