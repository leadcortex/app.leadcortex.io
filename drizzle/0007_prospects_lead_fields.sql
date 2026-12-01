ALTER TABLE "prospects" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ALTER COLUMN "status" SET DEFAULT 'queued';--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "industry" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "location" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "score" real;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "saved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "signal" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "avatar_url" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "company_logo_url" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "linkedin_url" text;--> statement-breakpoint
ALTER TABLE "prospects" ADD COLUMN "website_url" text;--> statement-breakpoint
CREATE INDEX "prospects_user_created_idx" ON "prospects" USING btree ("user_id","created_at");