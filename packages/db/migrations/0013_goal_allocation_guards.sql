-- Savings-goal allocation history is append-only (FR-GOAL-002, DATABASE.md §5): a mistake is
-- corrected with an opposite allocation, never by editing or deleting history. As with the
-- ledger (0004), only an erasure transaction (SET LOCAL ajkerhisab.erasure = 'on') may change
-- or remove rows.

CREATE OR REPLACE FUNCTION goal_allocations_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF ajkerhisab_erasure_allowed() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'goal allocations are append-only (% rejected); record an opposite allocation', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER goal_allocations_guard
  BEFORE UPDATE OR DELETE ON goal_allocations
  FOR EACH ROW EXECUTE FUNCTION goal_allocations_guard();
--> statement-breakpoint
CREATE TRIGGER goal_allocations_no_truncate
  BEFORE TRUNCATE ON goal_allocations
  FOR EACH STATEMENT EXECUTE FUNCTION ledger_no_truncate();
