CREATE SCHEMA IF NOT EXISTS "orders";
--> statement-breakpoint
CREATE TYPE "orders"."order_status" AS ENUM('pending', 'paid', 'preparing', 'ready', 'cancelled');--> statement-breakpoint
CREATE TABLE "orders"."orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"status" "orders"."order_status" DEFAULT 'pending' NOT NULL,
	"total_amount" numeric(10, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_total_amount_valid" CHECK ("total_amount" >= 0)
);
--> statement-breakpoint
CREATE INDEX "orders_customer_id_idx" ON "orders"."orders" USING btree ("customer_id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION orders.update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';
--> statement-breakpoint
CREATE TRIGGER update_orders_modtime
  BEFORE UPDATE ON orders.orders
  FOR EACH ROW
  EXECUTE PROCEDURE orders.update_modified_column();
