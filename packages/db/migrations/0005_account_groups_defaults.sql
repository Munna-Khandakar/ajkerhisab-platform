ALTER TABLE "account_groups" ADD COLUMN "default_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "account_groups_name_unique" ON "account_groups" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "account_groups_default_key_unique" ON "account_groups" USING btree ("workspace_id","default_key") WHERE "account_groups"."default_key" IS NOT NULL;