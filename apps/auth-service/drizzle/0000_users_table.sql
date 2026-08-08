CREATE SCHEMA IF NOT EXISTS "auth";

CREATE TYPE "auth"."user_role" AS ENUM('customer', 'admin', 'kitchen');

CREATE TABLE "auth"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(100) NOT NULL,
	"name" varchar(100) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"role" "auth"."user_role" DEFAULT 'customer' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_email_valid" CHECK (
		"email" = lower(btrim("email"))
		AND char_length("email") BETWEEN 3 AND 100
		AND "email" ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$'
	),
	CONSTRAINT "users_name_valid" CHECK (
		"name" = btrim("name")
		AND char_length("name") BETWEEN 2 AND 100
		AND "name" !~ '[[:cntrl:]]'
	),
	CONSTRAINT "users_password_hash_valid" CHECK (
		char_length("password_hash") BETWEEN 20 AND 255
		AND "password_hash" !~ '[[:space:]]'
	)
);

CREATE OR REPLACE FUNCTION auth.update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_modtime
  BEFORE UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE PROCEDURE auth.update_modified_column();
