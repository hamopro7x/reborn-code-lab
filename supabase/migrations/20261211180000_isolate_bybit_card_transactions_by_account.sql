-- Make Bybit card transaction identity account-scoped.
-- The table is exclusively owned by Bybit; each provider account may legally
-- expose the same transaction identifier without colliding with another account.
BEGIN;

LOCK TABLE public.bybit_card_txns IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.bybit_card_txns WHERE account_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot isolate Bybit transactions: null account_id rows exist';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.bybit_card_txns
    GROUP BY account_id, txn_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot isolate Bybit transactions: duplicate (account_id, txn_id) rows exist';
  END IF;
END
$$;

ALTER TABLE public.bybit_card_txns
  ALTER COLUMN account_id SET NOT NULL;

ALTER TABLE public.bybit_card_txns
  DROP CONSTRAINT bybit_card_txns_pkey;

ALTER TABLE public.bybit_card_txns
  ADD CONSTRAINT bybit_card_txns_pkey PRIMARY KEY (account_id, txn_id);

DROP INDEX IF EXISTS public.bybit_card_txns_account_txn_uniq;

COMMENT ON CONSTRAINT bybit_card_txns_pkey ON public.bybit_card_txns
  IS 'Transaction identity is unique within each Bybit account, not globally.';

COMMIT;
