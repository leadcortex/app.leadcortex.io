CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"domain" text DEFAULT '' NOT NULL,
	"industry" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"size" text DEFAULT '' NOT NULL,
	"revenue" text DEFAULT '' NOT NULL,
	"employees" integer DEFAULT 0 NOT NULL,
	"intent" text DEFAULT 'warm' NOT NULL,
	"saved" boolean DEFAULT false NOT NULL,
	"company_logo_url" text,
	"linkedin_url" text,
	"website_url" text,
	"description" text,
	"notes" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "companies_user_created_idx" ON "companies" USING btree ("user_id","created_at");