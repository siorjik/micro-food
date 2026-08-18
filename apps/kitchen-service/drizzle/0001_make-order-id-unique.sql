DROP INDEX "kitchen"."kitchen_tickets_order_id_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_tickets_order_id_unique" ON "kitchen"."kitchen_tickets" USING btree ("order_id");