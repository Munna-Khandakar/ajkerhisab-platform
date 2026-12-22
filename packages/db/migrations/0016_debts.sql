CREATE TYPE "public"."debt_direction" AS ENUM('borrowed', 'lent');--> statement-breakpoint
CREATE TABLE "debt_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"debt_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debt_entries_entry_unique" UNIQUE("entry_id")
);
--> statement-breakpoint
CREATE TABLE "debts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"direction" "debt_direction" NOT NULL,
	"name" text NOT NULL,
	"counterparty" text NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"principal" bigint NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"start_date" date NOT NULL,
	"due_date" date,
	"cancelled_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debts_workspace_id_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "debts_ledger_account_unique" UNIQUE("ledger_account_id"),
	CONSTRAINT "debts_principal_positive" CHECK ("debts"."principal" > 0),
	CONSTRAINT "debts_due_after_start" CHECK ("debts"."due_date" IS NULL OR "debts"."due_date" >= "debts"."start_date")
);
--> statement-breakpoint
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_debt_fk" FOREIGN KEY ("workspace_id","debt_id") REFERENCES "public"."debts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_entry_fk" FOREIGN KEY ("workspace_id","entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_ledger_account_fk" FOREIGN KEY ("workspace_id","ledger_account_id") REFERENCES "public"."ledger_accounts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "debt_entries_debt_idx" ON "debt_entries" USING btree ("workspace_id","debt_id");--> statement-breakpoint
CREATE INDEX "debts_workspace_idx" ON "debts" USING btree ("workspace_id","direction");