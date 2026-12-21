CREATE TYPE "public"."import_batch_status" AS ENUM('previewed', 'committed');--> statement-breakpoint
CREATE TYPE "public"."import_row_status" AS ENUM('ready', 'duplicate', 'error');--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"file_sha256" text NOT NULL,
	"row_count" integer NOT NULL,
	"status" "import_batch_status" DEFAULT 'previewed' NOT NULL,
	"imported_count" integer,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"committed_at" timestamp with time zone,
	CONSTRAINT "import_batches_workspace_id_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "import_batches_sha256_hex" CHECK ("import_batches"."file_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "import_batches_committed" CHECK (("import_batches"."status" = 'committed') = ("import_batches"."committed_at" IS NOT NULL AND "import_batches"."imported_count" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "import_rows" (
	"workspace_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"row_no" integer NOT NULL,
	"raw" jsonb,
	"fingerprint" text,
	"status" "import_row_status" NOT NULL,
	"error_code" text,
	"entry_id" uuid,
	CONSTRAINT "import_rows_batch_id_row_no_pk" PRIMARY KEY("batch_id","row_no"),
	CONSTRAINT "import_rows_error_code" CHECK (("import_rows"."status" = 'error') = ("import_rows"."error_code" IS NOT NULL)),
	CONSTRAINT "import_rows_row_no" CHECK ("import_rows"."row_no" >= 2)
);
--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_account_fk" FOREIGN KEY ("workspace_id","account_id") REFERENCES "public"."ledger_accounts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_batch_fk" FOREIGN KEY ("workspace_id","batch_id") REFERENCES "public"."import_batches"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_entry_fk" FOREIGN KEY ("workspace_id","entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_batches_file_idx" ON "import_batches" USING btree ("workspace_id","file_sha256");--> statement-breakpoint
CREATE INDEX "import_rows_fingerprint_idx" ON "import_rows" USING btree ("workspace_id","fingerprint");