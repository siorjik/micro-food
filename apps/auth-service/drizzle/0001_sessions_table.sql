CREATE TABLE "auth"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"refresh_token_hash" varchar(64) NOT NULL,
	"user_agent" varchar(500),
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_refresh_token_hash_unique" UNIQUE("refresh_token_hash"),
	CONSTRAINT "sessions_refresh_token_hash_valid" CHECK (
		"refresh_token_hash" ~ '^[a-f0-9]{64}$'
	),
	CONSTRAINT "sessions_expiration_valid" CHECK (
		"expires_at" > "created_at"
	),
	CONSTRAINT "sessions_revocation_valid" CHECK (
		"revoked_at" IS NULL OR "revoked_at" >= "created_at"
	)
);

ALTER TABLE "auth"."sessions"
	ADD CONSTRAINT "sessions_user_id_users_id_fk"
	FOREIGN KEY ("user_id")
	REFERENCES "auth"."users"("id")
	ON DELETE CASCADE;

CREATE INDEX "sessions_user_id_idx"
	ON "auth"."sessions" USING btree ("user_id");

CREATE INDEX "sessions_expires_at_idx"
	ON "auth"."sessions" USING btree ("expires_at");

CREATE TRIGGER update_sessions_modtime
	BEFORE UPDATE ON "auth"."sessions"
	FOR EACH ROW
	EXECUTE PROCEDURE auth.update_modified_column();
