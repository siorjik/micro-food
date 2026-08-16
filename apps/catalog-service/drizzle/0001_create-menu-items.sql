CREATE TABLE "catalog"."menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" varchar(500),
	"price" numeric(10, 2) NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_items_name_valid" CHECK ("name" = btrim("name") AND char_length("name") BETWEEN 2 AND 100),
	CONSTRAINT "menu_items_price_valid" CHECK ("price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "catalog"."menu_items" ADD CONSTRAINT "menu_items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "catalog"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_items_category_id_idx" ON "catalog"."menu_items" USING btree ("category_id");
--> statement-breakpoint
CREATE TRIGGER update_menu_items_modtime
  BEFORE UPDATE ON catalog.menu_items
  FOR EACH ROW
  EXECUTE PROCEDURE catalog.update_modified_column();
