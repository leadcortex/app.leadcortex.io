CREATE TABLE "crm_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" varchar(16) NOT NULL,
	"client_id" varchar(64) NOT NULL,
	"position" double precision NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_records_kind_check" CHECK ("crm_records"."kind" in ('lead', 'company', 'deal', 'task', 'sequence'))
);
--> statement-breakpoint
ALTER TABLE "crm_records" ADD CONSTRAINT "crm_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "crm_records_user_kind_client_unique" ON "crm_records" USING btree ("user_id","kind","client_id");--> statement-breakpoint
CREATE INDEX "crm_records_user_kind_position_idx" ON "crm_records" USING btree ("user_id","kind","position");