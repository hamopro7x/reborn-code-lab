-- REVIEW ONLY. Apply to the EXISTING database only with separate owner approval.
-- Does not modify historical orders, OAuth links or legacy tiktok_jobs.
BEGIN;
CREATE TABLE public.tiktok_browser_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.tiktok_accounts(id) ON DELETE CASCADE,
  generation uuid NOT NULL DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','starting','qr_ready','authenticated','approved','charging','done','manual','expired','uncertain','balance_read')),
  qr_image text CHECK (qr_image IS NULL OR (length(qr_image) < 180000 AND qr_image ~ '^data:image/png;base64,[A-Za-z0-9+/=]+$')),
  username text CHECK (username IS NULL OR username ~ '^[A-Za-z0-9_.]{1,32}$'),
  balance bigint CHECK (balance >= 0),
  coins integer CHECK (coins BETWEEN 1 AND 1000000),
  max_minor bigint CHECK (max_minor BETWEEN 1 AND 100000000),
  currency text CHECK (currency ~ '^[A-Z]{3}$'),
  approved_by uuid,
  approved_at timestamptz,
  claim_token uuid,
  lease_until timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '15 minutes',
  receipt text CHECK (length(receipt) BETWEEN 1 AND 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((order_id IS NOT NULL AND account_id IS NULL) OR (order_id IS NULL AND account_id IS NOT NULL)),
  CHECK (status NOT IN ('authenticated','approved','charging','done','uncertain','balance_read') OR (username IS NOT NULL AND balance IS NOT NULL)),
  CHECK (status NOT IN ('approved','charging','done','uncertain') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND coins IS NOT NULL AND max_minor IS NOT NULL AND currency IS NOT NULL)),
  CHECK (status <> 'done' OR receipt IS NOT NULL)
);
GRANT ALL ON public.tiktok_browser_sessions TO service_role;
REVOKE ALL ON public.tiktok_browser_sessions FROM anon, authenticated;
ALTER TABLE public.tiktok_browser_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY browser_sessions_service_only ON public.tiktok_browser_sessions TO service_role USING (true) WITH CHECK (true);
CREATE INDEX tiktok_browser_queue_idx ON public.tiktok_browser_sessions(status,created_at);
CREATE UNIQUE INDEX tiktok_browser_receipt_unique ON public.tiktok_browser_sessions(receipt) WHERE receipt IS NOT NULL;
CREATE UNIQUE INDEX tiktok_browser_account_session_unique ON public.tiktok_browser_sessions(account_id) WHERE account_id IS NOT NULL;
ALTER TABLE public.tiktok_accounts ADD COLUMN coin_balance bigint CHECK (coin_balance >= 0);
ALTER TABLE public.tiktok_accounts ADD COLUMN coin_balance_username text;
ALTER TABLE public.tiktok_accounts ADD COLUMN coin_balance_checked_at timestamptz;
CREATE FUNCTION public.tiktok_browser_touch() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
CREATE TRIGGER tiktok_browser_updated BEFORE UPDATE ON public.tiktok_browser_sessions FOR EACH ROW EXECUTE FUNCTION public.tiktok_browser_touch();

-- All mutations lock the parent order first, then its single session row.
CREATE OR REPLACE FUNCTION public.tiktok_browser_start(p_order uuid,p_capacity integer DEFAULT 2) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.tiktok_browser_sessions; o public.orders;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR o.status::text NOT IN ('awaiting_confirmation','confirmed') OR coalesce(o.payment_screenshot,'')='' THEN RAISE EXCEPTION 'ineligible'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.order_items i JOIN public.products p ON p.id=i.product_id JOIN public.categories c ON c.id=p.category_id WHERE i.order_id=p_order AND c.slug='tiktok-coins') THEN RAISE EXCEPTION 'ineligible'; END IF;
 PERFORM pg_advisory_xact_lock(684221901);
 IF p_capacity IS NULL OR p_capacity NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'invalid capacity'; END IF;
 IF (SELECT count(*) FROM public.tiktok_browser_sessions WHERE order_id IS DISTINCT FROM p_order AND status IN ('queued','starting','qr_ready','authenticated','approved','charging') AND expires_at>now() AND (lease_until IS NULL OR lease_until>now())) >= p_capacity THEN RAISE EXCEPTION 'capacity'; END IF;
 SELECT * INTO s FROM public.tiktok_browser_sessions WHERE order_id=p_order FOR UPDATE;
 IF NOT FOUND THEN
   INSERT INTO public.tiktok_browser_sessions(order_id) VALUES(p_order) RETURNING id INTO s.id;
 ELSIF s.approved_by IS NULL AND (s.status IN ('expired','manual','balance_read') OR s.expires_at<=now() OR (s.claim_token IS NOT NULL AND s.lease_until<=now())) THEN
   UPDATE public.tiktok_browser_sessions SET generation=gen_random_uuid(),status='queued',qr_image=NULL,username=NULL,balance=NULL,claim_token=NULL,lease_until=NULL,expires_at=now()+interval '15 minutes' WHERE id=s.id;
 END IF;
 RETURN s.id;
END $$;

CREATE FUNCTION public.tiktok_account_balance_start(p_account uuid,p_user uuid,p_capacity integer DEFAULT 1) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.tiktok_browser_sessions; has_existing boolean;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=p_user AND role::text='admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.tiktok_accounts WHERE id=p_account) THEN RAISE EXCEPTION 'account not found'; END IF;
 PERFORM pg_advisory_xact_lock(684221901);
 IF p_capacity IS NULL OR p_capacity NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'invalid capacity'; END IF;
 SELECT * INTO s FROM public.tiktok_browser_sessions WHERE account_id=p_account FOR UPDATE;
 has_existing := FOUND;
 IF has_existing AND s.status IN ('queued','starting','qr_ready','authenticated') AND s.expires_at>now() AND (s.lease_until IS NULL OR s.lease_until>now()) THEN RETURN s.id; END IF;
 IF (SELECT count(*) FROM public.tiktok_browser_sessions WHERE id IS DISTINCT FROM s.id AND status IN ('queued','starting','qr_ready','authenticated','approved','charging') AND expires_at>now() AND (lease_until IS NULL OR lease_until>now())) >= p_capacity THEN RAISE EXCEPTION 'capacity'; END IF;
 IF has_existing THEN
   UPDATE public.tiktok_browser_sessions SET generation=gen_random_uuid(),status='queued',qr_image=NULL,username=NULL,balance=NULL,coins=NULL,max_minor=NULL,currency=NULL,approved_by=NULL,approved_at=NULL,claim_token=NULL,lease_until=NULL,receipt=NULL,expires_at=now()+interval '15 minutes' WHERE id=s.id;
   RETURN s.id;
 END IF;
 INSERT INTO public.tiktok_browser_sessions(account_id) VALUES(p_account) RETURNING id INTO s.id;
 RETURN s.id;
END $$;


CREATE FUNCTION public.tiktok_account_balance_cancel(p_account uuid,p_generation uuid,p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.tiktok_browser_sessions;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=p_user AND role::text='admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO s FROM public.tiktok_browser_sessions WHERE account_id=p_account FOR UPDATE;
 IF NOT FOUND OR s.generation IS DISTINCT FROM p_generation OR s.status NOT IN ('queued','starting','qr_ready','authenticated') THEN RAISE EXCEPTION 'stale session'; END IF;
 UPDATE public.tiktok_browser_sessions SET status='manual',qr_image=NULL WHERE id=s.id;
END $$;

CREATE FUNCTION public.tiktok_account_balance_confirm(p_account uuid,p_generation uuid,p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.tiktok_browser_sessions;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=p_user AND role::text='admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO s FROM public.tiktok_browser_sessions WHERE account_id=p_account FOR UPDATE;
 IF NOT FOUND OR s.generation IS DISTINCT FROM p_generation OR s.status<>'authenticated' OR s.expires_at<=now() OR s.lease_until IS NULL OR s.lease_until<=now() OR s.username IS NULL OR s.balance IS NULL THEN RAISE EXCEPTION 'stale session'; END IF;
 UPDATE public.tiktok_accounts SET coin_balance=s.balance,coin_balance_username=s.username,coin_balance_checked_at=now(),updated_at=now() WHERE id=p_account;
 UPDATE public.tiktok_browser_sessions SET status='balance_read',qr_image=NULL,expires_at=now()+interval '30 minutes' WHERE id=s.id;
END $$;

CREATE FUNCTION public.tiktok_browser_approve(p_order uuid,p_generation uuid,p_user uuid,p_coins integer,p_max bigint,p_currency text,p_username text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.tiktok_browser_sessions; o public.orders;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR o.status::text<>'confirmed' OR coalesce(o.payment_screenshot,'')='' THEN RAISE EXCEPTION 'payment not reviewed'; END IF;
 IF p_coins IS NULL OR p_max IS NULL OR p_currency IS NULL OR p_username IS NULL THEN RAISE EXCEPTION 'missing approval'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_user AND role::text IN ('admin','employee')) THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO s FROM public.tiktok_browser_sessions WHERE order_id=p_order FOR UPDATE;
 IF NOT FOUND OR s.generation IS DISTINCT FROM p_generation OR s.status<>'authenticated' OR s.expires_at<=now() OR s.lease_until IS NULL OR s.lease_until<=now() OR s.username IS DISTINCT FROM p_username OR s.approved_by IS NOT NULL THEN RAISE EXCEPTION 'stale session'; END IF;
 UPDATE public.tiktok_browser_sessions SET status='approved',coins=p_coins,max_minor=p_max,currency=p_currency,approved_by=p_user,approved_at=now(),qr_image=NULL,expires_at=now()+interval '5 minutes' WHERE id=s.id;
END $$;


CREATE OR REPLACE FUNCTION public.tiktok_browser_claim() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.tiktok_browser_sessions;
BEGIN
 UPDATE public.tiktok_browser_sessions SET status=CASE WHEN status='charging' THEN 'uncertain' ELSE 'expired' END,qr_image=NULL
 WHERE status IN ('starting','qr_ready','authenticated','approved','charging') AND (lease_until<=now() OR expires_at<=now());
 SELECT b.* INTO s FROM public.tiktok_browser_sessions b LEFT JOIN public.orders o ON o.id=b.order_id
 WHERE b.status='queued' AND b.expires_at>now()
   AND (b.account_id IS NOT NULL OR (b.order_id IS NOT NULL AND o.status::text IN ('awaiting_confirmation','confirmed') AND coalesce(o.payment_screenshot,'')<>''))
 ORDER BY b.created_at FOR UPDATE OF b SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.tiktok_browser_sessions SET status='starting',claim_token=gen_random_uuid(),lease_until=now()+interval '45 seconds' WHERE id=s.id RETURNING * INTO s;
 RETURN jsonb_build_object('id',s.id,'generation',s.generation,'claim_token',s.claim_token,'expires_at',s.expires_at);
END $$;


CREATE OR REPLACE FUNCTION public.tiktok_browser_report(p_id uuid,p_generation uuid,p_claim uuid,p_event text,p_data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.tiktok_browser_sessions; o public.orders; oid uuid;
BEGIN
 SELECT order_id INTO oid FROM public.tiktok_browser_sessions WHERE id=p_id;
 IF oid IS NOT NULL THEN SELECT * INTO o FROM public.orders WHERE id=oid FOR UPDATE; END IF;
 SELECT * INTO s FROM public.tiktok_browser_sessions WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR s.generation IS DISTINCT FROM p_generation OR s.claim_token IS DISTINCT FROM p_claim OR s.lease_until IS NULL OR s.lease_until<=now() OR s.expires_at<=now() OR s.status NOT IN ('starting','qr_ready','authenticated','approved','charging','balance_read') THEN RAISE EXCEPTION 'stale worker'; END IF;
 IF s.status='balance_read' THEN
   IF p_event<>'heartbeat' THEN RAISE EXCEPTION 'invalid transition'; END IF;
   RETURN jsonb_build_object('status',s.status,'balance',s.balance,'username',s.username,'expires_at',s.expires_at);
 END IF;
 IF s.account_id IS NULL AND (o.status::text NOT IN ('awaiting_confirmation','confirmed') OR coalesce(o.payment_screenshot,'')='') AND s.status<>'charging' THEN
   UPDATE public.tiktok_browser_sessions SET status='expired',qr_image=NULL WHERE id=s.id;
   RETURN jsonb_build_object('status','expired');
 END IF;
 IF s.account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tiktok_accounts WHERE id=s.account_id) THEN
   UPDATE public.tiktok_browser_sessions SET status='expired',qr_image=NULL WHERE id=s.id;
   RETURN jsonb_build_object('status','expired');
 END IF;
 IF p_event='qr' AND s.status IN ('starting','qr_ready') THEN
   UPDATE public.tiktok_browser_sessions SET status='qr_ready',qr_image=p_data->>'qr' WHERE id=s.id;
 ELSIF p_event='account' AND s.status IN ('starting','qr_ready') THEN
   IF coalesce(p_data->>'username','')='' OR p_data->>'balance' IS NULL THEN RAISE EXCEPTION 'missing account'; END IF;
   UPDATE public.tiktok_browser_sessions SET status='authenticated',username=p_data->>'username',balance=(p_data->>'balance')::bigint,qr_image=NULL,expires_at=now()+interval '30 minutes' WHERE id=s.id;
 ELSIF p_event='charge' AND s.status='approved' AND s.account_id IS NULL THEN
   IF o.status::text<>'confirmed' OR s.username IS DISTINCT FROM p_data->>'username' OR s.coins IS DISTINCT FROM (p_data->>'coins')::integer OR s.currency IS DISTINCT FROM p_data->>'currency' OR coalesce((p_data->>'minor')::bigint,0)<=0 OR (p_data->>'minor')::bigint>s.max_minor THEN RAISE EXCEPTION 'payment mismatch'; END IF;
   UPDATE public.tiktok_browser_sessions SET status='charging',expires_at=now()+interval '2 minutes' WHERE id=s.id;
 ELSIF p_event='done' AND s.status='charging' AND s.account_id IS NULL THEN
   IF coalesce(p_data->>'receipt','')='' THEN RAISE EXCEPTION 'receipt required'; END IF;
   UPDATE public.tiktok_browser_sessions SET status='done',receipt=p_data->>'receipt',qr_image=NULL WHERE id=s.id;
 ELSIF p_event='manual' THEN
   UPDATE public.tiktok_browser_sessions SET status=CASE WHEN status='charging' THEN 'uncertain' ELSE 'manual' END,qr_image=NULL WHERE id=s.id;
 ELSIF p_event<>'heartbeat' THEN RAISE EXCEPTION 'invalid transition';
 END IF;
 UPDATE public.tiktok_browser_sessions SET lease_until=now()+interval '45 seconds' WHERE id=s.id RETURNING * INTO s;
 RETURN jsonb_build_object('status',s.status,'coins',s.coins,'max_minor',s.max_minor,'currency',s.currency,'balance',s.balance,'username',s.username,'expires_at',s.expires_at);
END $$;
REVOKE ALL ON FUNCTION public.tiktok_browser_start(uuid,integer),public.tiktok_browser_approve(uuid,uuid,uuid,integer,bigint,text,text),public.tiktok_browser_claim(),public.tiktok_browser_report(uuid,uuid,uuid,text,jsonb),public.tiktok_account_balance_start(uuid,uuid,integer),public.tiktok_account_balance_confirm(uuid,uuid,uuid),public.tiktok_account_balance_cancel(uuid,uuid,uuid),public.tiktok_browser_touch() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tiktok_browser_start(uuid,integer),public.tiktok_browser_approve(uuid,uuid,uuid,integer,bigint,text,text),public.tiktok_browser_claim(),public.tiktok_browser_report(uuid,uuid,uuid,text,jsonb),public.tiktok_account_balance_start(uuid,uuid,integer),public.tiktok_account_balance_confirm(uuid,uuid,uuid),public.tiktok_account_balance_cancel(uuid,uuid,uuid) TO service_role;
COMMIT;
