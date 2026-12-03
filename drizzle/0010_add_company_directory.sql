CREATE TABLE "company_directory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" varchar(16) NOT NULL,
	"source_id" varchar(64) NOT NULL,
	"country" varchar(2) NOT NULL,
	"name" text NOT NULL,
	"search_name" text NOT NULL,
	"domain" text,
	"domain_origin" varchar(16),
	"industry" text DEFAULT '' NOT NULL,
	"industry_code" varchar(16) DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"postal_code" varchar(16) DEFAULT '' NOT NULL,
	"region" varchar(64) DEFAULT '' NOT NULL,
	"employees" integer DEFAULT 0 NOT NULL,
	"size" varchar(32) DEFAULT '' NOT NULL,
	"category" varchar(64) DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"founded_on" varchar(10),
	"source_url" text NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"use_count" integer DEFAULT 0 NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "company_directory_source_uq" ON "company_directory" USING btree ("source","source_id");--> statement-breakpoint
CREATE INDEX "company_directory_country_name_idx" ON "company_directory" USING btree ("country","search_name");