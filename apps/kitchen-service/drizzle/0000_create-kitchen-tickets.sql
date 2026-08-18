CREATE SCHEMA IF NOT EXISTS "kitchen";
--> statement-breakpoint
CREATE TYPE "kitchen"."kitchen_ticket_status" AS ENUM('queued', 'preparing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "kitchen"."kitchen_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"status" "kitchen"."kitchen_ticket_status" DEFAULT 'queued' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"ready_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "kitchen_tickets_order_id_idx" ON "kitchen"."kitchen_tickets" USING btree ("order_id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION kitchen.update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';
--> statement-breakpoint
CREATE TRIGGER update_kitchen_tickets_modtime
  BEFORE UPDATE ON kitchen.kitchen_tickets
  FOR EACH ROW
  EXECUTE PROCEDURE kitchen.update_modified_column();
