-- Database-level guard: a purchase-side Bybit card record posted more than
-- 10 minutes behind its real purchase moment (consumeIdLifecycle) is a clearing
-- copy and is never stored, even if an old site version tries to ingest it.
-- Reversals and refunds are exempt. Existing rows are not touched. Safe to re-run.
CREATE OR REPLACE FUNCTION public.bybit_block_clearing_copy()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE side text; lc text; started numeric;
BEGIN
  side := coalesce(nullif(NEW.detail->>'side',''), NEW.txn_type, '');
  IF side NOT IN ('', '1') THEN RETURN NEW; END IF;
  BEGIN
    lc := CASE jsonb_typeof(NEW.detail->'raw')
      WHEN 'object' THEN NEW.detail->'raw'->>'consumeIdLifecycle'
      WHEN 'string' THEN ((NEW.detail->>'raw')::jsonb)->>'consumeIdLifecycle'
    END;
  EXCEPTION WHEN OTHERS THEN lc := NULL;
  END;
  lc := coalesce(lc, NEW.detail->>'consumeIdLifecycle');
  IF lc IS NULL OR lc !~ '^\d{16,20}$' THEN RETURN NEW; END IF;
  -- Snowflake id: high bits are milliseconds since 1288834974657.
  started := trunc(lc::numeric / 4194304) + 1288834974657;
  IF started <= 1500000000000 OR started >= 4000000000000 THEN RETURN NEW; END IF;
  IF NEW.txn_time - started > 600000 THEN RETURN NULL; END IF;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.bybit_block_clearing_copy() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bybit_block_clearing_copy ON public.bybit_card_txns;
CREATE TRIGGER bybit_block_clearing_copy
  BEFORE INSERT ON public.bybit_card_txns
  FOR EACH ROW EXECUTE FUNCTION public.bybit_block_clearing_copy();
