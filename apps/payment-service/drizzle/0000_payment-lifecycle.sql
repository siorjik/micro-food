CREATE SCHEMA IF NOT EXISTS "payment";
--> statement-breakpoint
CREATE TYPE "payment"."payment_status" AS ENUM('creating', 'requires_payment_method', 'requires_confirmation', 'requires_action', 'processing', 'requires_capture', 'canceled', 'succeeded');--> statement-breakpoint
CREATE TABLE "payment"."outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routing_key" varchar(255) NOT NULL,
	"message_id" varchar(255) NOT NULL,
	"payload" jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "payment"."payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"stripe_payment_intent_id" varchar(255),
	"idempotency_key" varchar(255) NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" varchar(3) NOT NULL,
	"status" "payment"."payment_status" DEFAULT 'creating' NOT NULL,
	"failure_code" varchar(255),
	"last_provider_event_created_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_amount_cents_valid" CHECK ("payment"."payments"."amount_cents" > 0 AND "payment"."payments"."amount_cents" <= 99999999),
	CONSTRAINT "payments_currency_valid" CHECK ("payment"."payments"."currency" ~ '^[a-z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "payment"."stripe_webhook_events" (
	"event_id" varchar(255) PRIMARY KEY NOT NULL,
	"type" varchar(255) NOT NULL,
	"object_id" varchar(255) NOT NULL,
	"event_created_at" timestamp with time zone NOT NULL,
	"outcome" varchar(64) DEFAULT 'received' NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "payment_outbox_message_id_unique" ON "payment"."outbox" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "payment_outbox_pending_idx" ON "payment"."outbox" USING btree ("published_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_order_id_unique" ON "payment"."payments" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_stripe_intent_id_unique" ON "payment"."payments" USING btree ("stripe_payment_intent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_idempotency_key_unique" ON "payment"."payments" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "stripe_webhook_events_object_idx" ON "payment"."stripe_webhook_events" USING btree ("object_id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION payment.update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';
--> statement-breakpoint
CREATE TRIGGER update_payments_modtime
  BEFORE UPDATE ON payment.payments
  FOR EACH ROW
  EXECUTE PROCEDURE payment.update_modified_column();
