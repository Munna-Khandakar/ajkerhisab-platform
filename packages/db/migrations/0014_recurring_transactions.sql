CREATE TYPE "public"."recurring_occurrence_status" AS ENUM('recorded', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."recurring_frequency" AS ENUM('weekly', 'monthly', 'yearly');--> statement-breakpoint
CREATE TYPE "public"."recurring_status" AS ENUM('active', 'paused');--> statement-breakpoint
CREATE TABLE "recurring_occurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"occurrence_date" date NOT NULL,
	"status" "recurring_occurrence_status" NOT NULL,
	"entry_id" uuid,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_occurrences_template_date_unique" UNIQUE("template_id","occurrence_date"),
	CONSTRAINT "recurring_occurrences_entry_unique" UNIQUE("entry_id"),
	CONSTRAINT "recurring_occurrences_entry_status" CHECK (("recurring_occurrences"."status" = 'recorded') = ("recurring_occurrences"."entry_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "recurring_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "category_kind" NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"account_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"payee_id" uuid,
	"frequency" "recurring_frequency" NOT NULL,
	"interval" integer DEFAULT 1 NOT NULL,
	"anchor_day" smallint NOT NULL,
	"next_date" date NOT NULL,
	"status" "recurring_status" DEFAULT 'active' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_templates_workspace_id_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "recurring_templates_amount_positive" CHECK ("recurring_templates"."amount" > 0),
	CONSTRAINT "recurring_templates_interval" CHECK ("recurring_templates"."interval" between 1 and 12),
	CONSTRAINT "recurring_templates_anchor_day" CHECK ("recurring_templates"."anchor_day" between 1 and 31)
);
--> statement-breakpoint
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_template_fk" FOREIGN KEY ("workspace_id","template_id") REFERENCES "public"."recurring_templates"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_entry_fk" FOREIGN KEY ("workspace_id","entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_templates" ADD CONSTRAINT "recurring_templates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_templates" ADD CONSTRAINT "recurring_templates_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_templates" ADD CONSTRAINT "recurring_templates_account_fk" FOREIGN KEY ("workspace_id","account_id") REFERENCES "public"."ledger_accounts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_templates" ADD CONSTRAINT "recurring_templates_category_fk" FOREIGN KEY ("workspace_id","category_id") REFERENCES "public"."categories"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_templates" ADD CONSTRAINT "recurring_templates_payee_fk" FOREIGN KEY ("workspace_id","payee_id") REFERENCES "public"."payees"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurring_occurrences_template_idx" ON "recurring_occurrences" USING btree ("workspace_id","template_id","occurrence_date");--> statement-breakpoint
CREATE INDEX "recurring_templates_workspace_next_idx" ON "recurring_templates" USING btree ("workspace_id","next_date");