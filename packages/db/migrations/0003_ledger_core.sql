CREATE TYPE "public"."journal_entry_kind" AS ENUM('income', 'expense', 'transfer', 'card_payment', 'refund', 'reversal', 'opening_balance', 'debt_open', 'debt_repayment', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."journal_entry_source" AS ENUM('manual', 'import', 'recurring', 'ai_draft', 'bill', 'system');--> statement-breakpoint
CREATE TYPE "public"."journal_entry_status" AS ENUM('posted', 'reversed');--> statement-breakpoint
CREATE TYPE "public"."ledger_account_class" AS ENUM('asset', 'liability', 'equity', 'income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."ledger_account_subtype" AS ENUM('cash', 'bank', 'bkash', 'nagad', 'rocket', 'mobile_wallet', 'savings', 'loan_receivable', 'other_asset', 'credit_card', 'loan_payable', 'other_liability', 'opening_equity', 'income_category', 'expense_category');--> statement-breakpoint
CREATE TABLE "account_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_groups_workspace_id_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"workspace_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"response" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_workspace_id_actor_user_id_key_pk" PRIMARY KEY("workspace_id","actor_user_id","key")
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"entry_date" date NOT NULL,
	"kind" "journal_entry_kind" NOT NULL,
	"status" "journal_entry_status" DEFAULT 'posted' NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"description" text,
	"note" text,
	"source" "journal_entry_source" DEFAULT 'manual' NOT NULL,
	"reverses_entry_id" uuid,
	"refund_of_entry_id" uuid,
	"replaces_entry_id" uuid,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_entries_workspace_id_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "journal_entries_currency_format" CHECK (currency ~ '^[A-Z]{3}$'),
	CONSTRAINT "journal_entries_reversal_link" CHECK (("journal_entries"."kind" = 'reversal') = ("journal_entries"."reverses_entry_id" IS NOT NULL)),
	CONSTRAINT "journal_entries_refund_link" CHECK (("journal_entries"."kind" = 'refund') = ("journal_entries"."refund_of_entry_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"line_no" smallint NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"memo" text,
	CONSTRAINT "journal_lines_entry_line_no" UNIQUE("entry_id","line_no"),
	CONSTRAINT "journal_lines_amount_nonzero" CHECK ("journal_lines"."amount" <> 0),
	CONSTRAINT "journal_lines_currency_format" CHECK (currency ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "ledger_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"class" "ledger_account_class" NOT NULL,
	"subtype" "ledger_account_subtype" NOT NULL,
	"name" text NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"group_id" uuid,
	"institution_label" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_accounts_workspace_id_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "ledger_accounts_currency_format" CHECK (currency ~ '^[A-Z]{3}$'),
	CONSTRAINT "ledger_accounts_subtype_matches_class" CHECK (("ledger_accounts"."class" = 'asset' AND "ledger_accounts"."subtype" IN ('cash','bank','bkash','nagad','rocket','mobile_wallet','savings','loan_receivable','other_asset'))
       OR ("ledger_accounts"."class" = 'liability' AND "ledger_accounts"."subtype" IN ('credit_card','loan_payable','other_liability'))
       OR ("ledger_accounts"."class" = 'equity' AND "ledger_accounts"."subtype" = 'opening_equity')
       OR ("ledger_accounts"."class" = 'income' AND "ledger_accounts"."subtype" = 'income_category')
       OR ("ledger_accounts"."class" = 'expense' AND "ledger_accounts"."subtype" = 'expense_category'))
);
--> statement-breakpoint
ALTER TABLE "account_groups" ADD CONSTRAINT "account_groups_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_reverses_fk" FOREIGN KEY ("workspace_id","reverses_entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_refund_of_fk" FOREIGN KEY ("workspace_id","refund_of_entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_replaces_fk" FOREIGN KEY ("workspace_id","replaces_entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_entry_fk" FOREIGN KEY ("workspace_id","entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_account_fk" FOREIGN KEY ("workspace_id","ledger_account_id") REFERENCES "public"."ledger_accounts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_group_fk" FOREIGN KEY ("workspace_id","group_id") REFERENCES "public"."account_groups"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_idx" ON "idempotency_keys" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_entries_one_reversal" ON "journal_entries" USING btree ("reverses_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_entries_one_replacement" ON "journal_entries" USING btree ("replaces_entry_id");--> statement-breakpoint
CREATE INDEX "journal_entries_workspace_date_idx" ON "journal_entries" USING btree ("workspace_id","entry_date","id");--> statement-breakpoint
CREATE INDEX "journal_entries_refund_of_idx" ON "journal_entries" USING btree ("refund_of_entry_id");--> statement-breakpoint
CREATE INDEX "journal_lines_account_idx" ON "journal_lines" USING btree ("workspace_id","ledger_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_accounts_one_opening_equity" ON "ledger_accounts" USING btree ("workspace_id","currency") WHERE "ledger_accounts"."subtype" = 'opening_equity';--> statement-breakpoint
CREATE INDEX "ledger_accounts_workspace_idx" ON "ledger_accounts" USING btree ("workspace_id","class");