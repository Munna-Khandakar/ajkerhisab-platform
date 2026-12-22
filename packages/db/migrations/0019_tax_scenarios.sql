CREATE TABLE "tax_scenarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"income_year" text NOT NULL,
	"rule_version" text NOT NULL,
	"inputs" jsonb NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_scenarios_workspace_id_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "tax_scenarios_name_length" CHECK (char_length("tax_scenarios"."name") between 1 and 80),
	CONSTRAINT "tax_scenarios_income_year" CHECK ("tax_scenarios"."income_year" ~ '^[0-9]{4}-[0-9]{2}$')
);
--> statement-breakpoint
ALTER TABLE "tax_scenarios" ADD CONSTRAINT "tax_scenarios_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_scenarios" ADD CONSTRAINT "tax_scenarios_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tax_scenarios_workspace_idx" ON "tax_scenarios" USING btree ("workspace_id","updated_at");