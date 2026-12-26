CREATE TABLE public.tiktok_order_oauth_states (
 state_hash text PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.tiktok_order_oauth_states TO service_role;
ALTER TABLE public.tiktok_order_oauth_states ENABLE ROW LEVEL SECURITY;
CREATE INDEX tiktok_order_oauth_order_idx ON public.tiktok_order_oauth_states(order_id);
CREATE INDEX tiktok_order_oauth_expiry_idx ON public.tiktok_order_oauth_states(expires_at);
CREATE TABLE public.tiktok_order_links (
 order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE RESTRICT,
 account_id uuid NOT NULL REFERENCES public.tiktok_accounts(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.tiktok_order_links TO service_role;
ALTER TABLE public.tiktok_order_links ENABLE ROW LEVEL SECURITY;
CREATE INDEX tiktok_order_links_account_idx ON public.tiktok_order_links(account_id);
CREATE FUNCTION public.tiktok_order_touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER tiktok_order_oauth_touch BEFORE UPDATE ON public.tiktok_order_oauth_states FOR EACH ROW EXECUTE FUNCTION public.tiktok_order_touch_updated_at();
CREATE TRIGGER tiktok_order_links_touch BEFORE UPDATE ON public.tiktok_order_links FOR EACH ROW EXECUTE FUNCTION public.tiktok_order_touch_updated_at();
CREATE FUNCTION public.tiktok_finish_order_link(p_state_hash text, p_account_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_order uuid; v_status text; v_proof text; v_account uuid;
BEGIN
 SELECT order_id INTO v_order FROM public.tiktok_order_oauth_states WHERE state_hash=p_state_hash AND used_at IS NOT NULL AND expires_at>now();
 IF v_order IS NULL THEN RAISE EXCEPTION 'Invalid order linking session'; END IF;
 SELECT status::text,payment_screenshot INTO v_status,v_proof FROM public.orders WHERE id=v_order FOR UPDATE;
 IF v_status NOT IN ('awaiting_confirmation','confirmed') OR v_proof IS NULL OR length(v_proof)=0 THEN RAISE EXCEPTION 'Order not eligible for linking'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.order_items i JOIN public.products p ON p.id=i.product_id JOIN public.categories c ON c.id=p.category_id WHERE i.order_id=v_order AND c.slug='tiktok-coins') THEN RAISE EXCEPTION 'Not a TikTok recharge order'; END IF;
 INSERT INTO public.tiktok_order_links(order_id,account_id) VALUES(v_order,p_account_id) ON CONFLICT(order_id) DO NOTHING;
 SELECT account_id INTO v_account FROM public.tiktok_order_links WHERE order_id=v_order;
 IF v_account IS DISTINCT FROM p_account_id THEN RAISE EXCEPTION 'Order already linked to another account'; END IF;
 RETURN v_account;
END; $$;
REVOKE ALL ON FUNCTION public.tiktok_finish_order_link(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tiktok_finish_order_link(text,uuid) TO service_role;