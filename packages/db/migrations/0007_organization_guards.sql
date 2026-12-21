-- Category integrity enforced by PostgreSQL itself (FR-ORG-001, DATABASE.md §4.1).
-- The application validates first (CategoriesService); this trigger is the last line of defence.
--
-- 1. A category's ledger account has the matching class: income ↔ income_category,
--    expense ↔ expense_category. So income and expense reports can't be mixed up.
-- 2. A category's kind and ledger account never change after creation.
-- 3. One level of nesting: a parent is a top-level category of the same kind, and a category
--    that has subcategories can't become a subcategory itself.

CREATE OR REPLACE FUNCTION categories_check_integrity() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_subtype ledger_account_subtype;
  v_parent_kind category_kind;
  v_parent_parent uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.kind <> OLD.kind OR NEW.ledger_account_id <> OLD.ledger_account_id THEN
      RAISE EXCEPTION 'category % kind and ledger account are immutable', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    SELECT subtype INTO v_subtype FROM ledger_accounts
     WHERE workspace_id = NEW.workspace_id AND id = NEW.ledger_account_id;
    IF v_subtype IS DISTINCT FROM (NEW.kind::text || '_category')::ledger_account_subtype THEN
      RAISE EXCEPTION 'category % ledger account must be an % category account', NEW.id, NEW.kind
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.parent_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id) THEN
    SELECT kind, parent_id INTO v_parent_kind, v_parent_parent FROM categories
     WHERE workspace_id = NEW.workspace_id AND id = NEW.parent_id;
    IF v_parent_kind IS DISTINCT FROM NEW.kind OR v_parent_parent IS NOT NULL THEN
      RAISE EXCEPTION 'category % parent must be a top-level % category', NEW.id, NEW.kind
        USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND EXISTS (
      SELECT 1 FROM categories WHERE workspace_id = NEW.workspace_id AND parent_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'category % has subcategories and cannot be nested', NEW.id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER categories_integrity
  BEFORE INSERT OR UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION categories_check_integrity();
