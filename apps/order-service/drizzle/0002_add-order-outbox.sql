CREATE TABLE "orders"."outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routing_key" varchar(255) NOT NULL,
	"message_id" varchar(255) NOT NULL,
	"payload" jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" varchar(500),
	"locked_by" varchar(255),
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "order_outbox_message_id_unique" ON "orders"."outbox" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "order_outbox_pending_idx" ON "orders"."outbox" USING btree ("published_at","locked_until","created_at");