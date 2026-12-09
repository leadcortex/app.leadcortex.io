ALTER TABLE "lead_list_items" ADD COLUMN "page" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_lists" ADD COLUMN "page_names" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_list_items" ADD CONSTRAINT "lead_list_items_page_check" CHECK ("lead_list_items"."page" between 0 and 49);--> statement-breakpoint
ALTER TABLE "lead_lists" ADD CONSTRAINT "lead_lists_page_names_check" CHECK (cardinality("lead_lists"."page_names") <= 50);