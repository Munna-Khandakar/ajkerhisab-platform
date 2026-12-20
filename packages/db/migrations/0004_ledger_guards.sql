-- Ledger integrity guarantees enforced by PostgreSQL itself (DATABASE.md §4.2).
-- The application validates first (LedgerService); these triggers are the last line of defence.
--
-- Erasure: account deletion removes a sole-owned workspace with all its data. That transaction
-- opts in with SET LOCAL ajkerhisab.erasure = 'on'; nothing else may delete ledger history.

CREATE OR REPLACE FUNCTION ajkerhisab_erasure_allowed() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('ajkerhisab.erasure', true), '') = 'on'
$$;
--> statement-breakpoint

-- 1. Every entry balances, has at least two lines and uses one currency — checked at COMMIT,
--    so an entry and its lines can be inserted in any order within one transaction.
CREATE OR REPLACE FUNCTION journal_entry_check_balanced() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_entry_id uuid;
  v_currency text;
  v_lines integer;
  v_sum numeric;
  v_mixed integer;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN
    v_entry_id := NEW.id;
  ELSE
    v_entry_id := NEW.entry_id;
  END IF;

  SELECT currency INTO v_currency FROM journal_entries WHERE id = v_entry_id;
  IF NOT FOUND THEN
    RETURN NULL; -- removed later in the same transaction (erasure)
  END IF;

  SELECT count(*), coalesce(sum(amount), 0) INTO v_lines, v_sum
    FROM journal_lines WHERE entry_id = v_entry_id;
  IF v_lines < 2 THEN
    RAISE EXCEPTION 'journal entry % must have at least two lines', v_entry_id
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_sum <> 0 THEN
    RAISE EXCEPTION 'journal entry % is not balanced', v_entry_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(*) INTO v_mixed
    FROM journal_lines l
    JOIN ledger_accounts a ON a.id = l.ledger_account_id
   WHERE l.entry_id = v_entry_id
     AND (l.currency <> v_currency OR a.currency <> v_currency);
  IF v_mixed > 0 THEN
    RAISE EXCEPTION 'journal entry % mixes currencies', v_entry_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_entries_balanced
  AFTER INSERT ON journal_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION journal_entry_check_balanced();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_lines_balanced
  AFTER INSERT ON journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION journal_entry_check_balanced();
--> statement-breakpoint

-- 2. Lines can only be added while their entry is being created (same transaction), and are
--    never updated or deleted afterwards.
CREATE OR REPLACE FUNCTION journal_lines_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1 FROM journal_entries
       WHERE id = NEW.entry_id AND created_at = transaction_timestamp()
    ) THEN
      RAISE EXCEPTION 'lines cannot be added to an existing journal entry'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF ajkerhisab_erasure_allowed() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'posted journal lines are immutable (% rejected)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER journal_lines_guard
  BEFORE INSERT OR UPDATE OR DELETE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION journal_lines_guard();
--> statement-breakpoint

-- 3. Posted entries: financial fields never change. Only descriptive fields may be edited, and
--    status may move posted → reversed exactly once. Entries are never deleted.
CREATE OR REPLACE FUNCTION journal_entries_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF ajkerhisab_erasure_allowed() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'journal entries cannot be deleted; post a reversal instead'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
     OR NEW.entry_date IS DISTINCT FROM OLD.entry_date
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.reverses_entry_id IS DISTINCT FROM OLD.reverses_entry_id
     OR NEW.refund_of_entry_id IS DISTINCT FROM OLD.refund_of_entry_id
     OR NEW.replaces_entry_id IS DISTINCT FROM OLD.replaces_entry_id
     OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'financial fields of a posted journal entry are immutable'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (OLD.status = 'posted' AND NEW.status = 'reversed') THEN
    RAISE EXCEPTION 'journal entry status can only change from posted to reversed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER journal_entries_guard
  BEFORE UPDATE OR DELETE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION journal_entries_guard();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION ledger_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% cannot be truncated', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER journal_entries_no_truncate
  BEFORE TRUNCATE ON journal_entries
  FOR EACH STATEMENT EXECUTE FUNCTION ledger_no_truncate();
--> statement-breakpoint
CREATE TRIGGER journal_lines_no_truncate
  BEFORE TRUNCATE ON journal_lines
  FOR EACH STATEMENT EXECUTE FUNCTION ledger_no_truncate();
--> statement-breakpoint

-- 4. An account's class, subtype and currency are fixed once it has journal lines.
CREATE OR REPLACE FUNCTION ledger_accounts_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.class IS DISTINCT FROM OLD.class
      OR NEW.subtype IS DISTINCT FROM OLD.subtype
      OR NEW.currency IS DISTINCT FROM OLD.currency
      OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id)
     AND EXISTS (SELECT 1 FROM journal_lines WHERE ledger_account_id = OLD.id) THEN
    RAISE EXCEPTION 'type and currency of an account with history cannot change'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ledger_accounts_guard
  BEFORE UPDATE ON ledger_accounts
  FOR EACH ROW EXECUTE FUNCTION ledger_accounts_guard();
