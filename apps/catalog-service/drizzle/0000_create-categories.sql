CREATE SCHEMA IF NOT EXISTS "catalog";
--> statement-breakpoint
CREATE TABLE "catalog"."categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_name_valid" CHECK ("name" = btrim("name") AND char_length("name") BETWEEN 2 AND 100)
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION catalog.update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';
--> statement-breakpoint
CREATE TRIGGER update_categories_modtime
  BEFORE UPDATE ON catalog.categories
  FOR EACH ROW
  EXECUTE PROCEDURE catalog.update_modified_column();
