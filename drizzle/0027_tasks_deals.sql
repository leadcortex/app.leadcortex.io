CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"prospect_id" uuid,
	"company_id" uuid,
	"name" text NOT NULL,
	"amount_cents" integer DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'eur' NOT NULL,
	"stage" text DEFAULT 'qualified' NOT NULL,
	"probability" integer DEFAULT 0 NOT NULL,
	"close_date" date,
	"next_step" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deals_name_check" CHECK (char_length("deals"."name") between 1 and 200),
	CONSTRAINT "deals_amount_check" CHECK ("deals"."amount_cents" >= 0),
	CONSTRAINT "deals_currency_check" CHECK ("deals"."currency" ~ '^[a-z]{3}$'),
	CONSTRAINT "deals_stage_check" CHECK ("deals"."stage" in ('qualified', 'proposal', 'negotiation', 'won', 'lost')),
	CONSTRAINT "deals_probability_check" CHECK ("deals"."probability" between 0 and 100),
	CONSTRAINT "deals_next_step_check" CHECK (char_length("deals"."next_step") <= 500),
	CONSTRAINT "deals_notes_check" CHECK (char_length("deals"."notes") <= 5000)
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"prospect_id" uuid,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"priority" text DEFAULT 'med' NOT NULL,
	"status" text DEFAULT 'todo' NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"due_at" timestamp with time zone,
	"description" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"subtasks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_title_check" CHECK (char_length("tasks"."title") between 1 and 200),
	CONSTRAINT "tasks_type_check" CHECK ("tasks"."type" in ('call', 'email', 'linkedin', 'follow-up')),
	CONSTRAINT "tasks_priority_check" CHECK ("tasks"."priority" in ('high', 'med', 'low')),
	CONSTRAINT "tasks_status_check" CHECK ("tasks"."status" in ('todo', 'in-progress', 'blocked', 'done')),
	CONSTRAINT "tasks_description_check" CHECK (char_length("tasks"."description") <= 2000),
	CONSTRAINT "tasks_tags_check" CHECK (cardinality("tasks"."tags") <= 20),
	CONSTRAINT "tasks_subtasks_check" CHECK (jsonb_typeof("tasks"."subtasks") = 'array' and jsonb_array_length("tasks"."subtasks") <= 50 and pg_column_size("tasks"."subtasks") <= 32768)
);
--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deals_user_stage_idx" ON "deals" USING btree ("user_id","stage");--> statement-breakpoint
CREATE INDEX "tasks_user_done_due_idx" ON "tasks" USING btree ("user_id","done","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "companies_id_user_uidx" ON "companies" USING btree ("id","user_id");