CREATE TABLE "company_sirens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"company_key" text NOT NULL,
	"siren" varchar(9),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_sirens_siren_check" CHECK ("company_sirens"."siren" ~ '^[0-9]{9}$'),
	CONSTRAINT "company_sirens_key_check" CHECK (length("company_sirens"."company_key") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "company_sirens" ADD CONSTRAINT "company_sirens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_sirens_user_key_uidx" ON "company_sirens" USING btree ("user_id","company_key");