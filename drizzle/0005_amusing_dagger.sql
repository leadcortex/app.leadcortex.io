-- drizzle/0005_amusing_dagger.sql

CREATE TABLE "user_api_keys" (
	"user_id" uuid NOT NULL,
	"provider" varchar(32) NOT NULL,
	"encrypted_key" text NOT NULL,
	"last4" varchar(4) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_api_keys_user_id_provider_pk" PRIMARY KEY("user_id","provider")
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"role" varchar(120),
	"icp" varchar(2000),
	"channel" varchar(120),
	"sector" varchar(120),
	"goal" varchar(120),
	"tone" varchar(120),
	"value_proposition" varchar(2000),
	"objections" varchar(2000),
	"completed_at" timestamp with time zone,
	"skipped_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_api_keys" ADD CONSTRAINT "user_api_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;