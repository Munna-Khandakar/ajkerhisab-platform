CREATE TYPE "public"."feature_state" AS ENUM('coming_soon', 'available', 'enabled', 'disabled');--> statement-breakpoint
CREATE TABLE "feature_catalog" (
	"key" text PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"state" "feature_state" DEFAULT 'coming_soon' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
