CREATE TABLE "sequence_opt_outs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sequence_opt_outs_hash_check" CHECK ("sequence_opt_outs"."email_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "sequence_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"step_position" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"gmail_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sequence_sends_status_check" CHECK ("sequence_sends"."status" in ('pending', 'sent', 'failed')),
	CONSTRAINT "sequence_sends_step_check" CHECK ("sequence_sends"."step_position" between 0 and 11),
	CONSTRAINT "sequence_sends_message_check" CHECK (char_length("sequence_sends"."gmail_message_id") <= 200)
);
--> statement-breakpoint
ALTER TABLE "sequence_enrollments" ADD COLUMN "reply_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sequence_opt_outs" ADD CONSTRAINT "sequence_opt_outs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sequence_sends" ADD CONSTRAINT "sequence_sends_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sequence_opt_outs_user_hash_uidx" ON "sequence_opt_outs" USING btree ("user_id","email_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "sequence_sends_enrollment_step_uidx" ON "sequence_sends" USING btree ("enrollment_id","step_position");--> statement-breakpoint
CREATE INDEX "sequence_sends_user_created_idx" ON "sequence_sends" USING btree ("user_id","created_at");