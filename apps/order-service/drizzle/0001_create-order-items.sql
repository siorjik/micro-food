CREATE TABLE "orders"."order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"menu_item_id" uuid NOT NULL,
	"name_snapshot" varchar(255) NOT NULL,
	"unit_price_snapshot" numeric(10, 2) NOT NULL,
	"quantity" integer NOT NULL,
	"total_price" numeric(10, 2) NOT NULL,
	CONSTRAINT "order_items_name_snapshot_valid" CHECK ("name_snapshot" = btrim("name_snapshot") AND char_length("name_snapshot") BETWEEN 1 AND 255),
	CONSTRAINT "order_items_unit_price_snapshot_valid" CHECK ("unit_price_snapshot" >= 0),
	CONSTRAINT "order_items_quantity_valid" CHECK ("quantity" > 0),
	CONSTRAINT "order_items_total_price_valid" CHECK ("total_price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "orders"."order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_items_order_id_idx" ON "orders"."order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_menu_item_id_idx" ON "orders"."order_items" USING btree ("menu_item_id");