CREATE TABLE "sequence_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence_id" uuid NOT NULL,
	"prospect_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"current_step" integer DEFAULT 0 NOT NULL,
	"next_run_at" timestamp with time zone,
	"last_sent_at" timestamp with time zone,
	"gmail_thread_id" text,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sequence_enrollments_status_check" CHECK ("sequence_enrollments"."status" in ('active', 'paused', 'replied', 'finished', 'unsubscribed', 'error')),
	CONSTRAINT "sequence_enrollments_step_check" CHECK ("sequence_enrollments"."current_step" between 0 and 12),
	CONSTRAINT "sequence_enrollments_thread_check" CHECK (char_length("sequence_enrollments"."gmail_thread_id") <= 200),
	CONSTRAINT "sequence_enrollments_error_check" CHECK (char_length("sequence_enrollments"."last_error") <= 500)
);
--> statement-breakpoint
CREATE TABLE "sequence_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"type" text NOT NULL,
	"delay_days" integer DEFAULT 0 NOT NULL,
	"subject" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sequence_steps_position_check" CHECK ("sequence_steps"."position" between 0 and 11),
	CONSTRAINT "sequence_steps_type_check" CHECK ("sequence_steps"."type" in ('email', 'linkedin', 'call')),
	CONSTRAINT "sequence_steps_delay_check" CHECK ("sequence_steps"."delay_days" between 0 and 365),
	CONSTRAINT "sequence_steps_subject_check" CHECK (char_length("sequence_steps"."subject") <= 200),
	CONSTRAINT "sequence_steps_body_check" CHECK (char_length("sequence_steps"."body") between 1 and 5000)
);
--> statement-breakpoint
CREATE TABLE "sequences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"goal" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sequences_name_check" CHECK (char_length("sequences"."name") between 1 and 120),
	CONSTRAINT "sequences_goal_check" CHECK (char_length("sequences"."goal") <= 500),
	CONSTRAINT "sequences_status_check" CHECK ("sequences"."status" in ('draft', 'active', 'paused', 'archived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sequences_id_user_uidx" ON "sequences" USING btree ("id","user_id");--> statement-breakpoint
ALTER TABLE "sequence_enrollments" ADD CONSTRAINT "sequence_enrollments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sequence_enrollments" ADD CONSTRAINT "sequence_enrollments_sequence_owner_fk" FOREIGN KEY ("sequence_id","user_id") REFERENCES "public"."sequences"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sequence_enrollments" ADD CONSTRAINT "sequence_enrollments_prospect_owner_fk" FOREIGN KEY ("prospect_id","user_id") REFERENCES "public"."prospects"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sequence_steps" ADD CONSTRAINT "sequence_steps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sequence_steps" ADD CONSTRAINT "sequence_steps_sequence_owner_fk" FOREIGN KEY ("sequence_id","user_id") REFERENCES "public"."sequences"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sequences" ADD CONSTRAINT "sequences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sequence_enrollments_sequence_prospect_uidx" ON "sequence_enrollments" USING btree ("sequence_id","prospect_id");--> statement-breakpoint
CREATE INDEX "sequence_enrollments_status_next_run_idx" ON "sequence_enrollments" USING btree ("status","next_run_at");--> statement-breakpoint
CREATE INDEX "sequence_enrollments_prospect_idx" ON "sequence_enrollments" USING btree ("prospect_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sequence_steps_sequence_position_uidx" ON "sequence_steps" USING btree ("sequence_id","position");--> statement-breakpoint
CREATE INDEX "sequences_user_created_idx" ON "sequences" USING btree ("user_id","created_at");