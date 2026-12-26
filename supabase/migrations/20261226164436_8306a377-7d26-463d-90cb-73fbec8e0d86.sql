ALTER TABLE public.tiktok_order_oauth_states DROP CONSTRAINT tiktok_order_oauth_states_order_id_fkey;
ALTER TABLE public.tiktok_order_oauth_states ADD CONSTRAINT tiktok_order_oauth_states_order_id_fkey FOREIGN KEY(order_id) REFERENCES public.orders(id) ON DELETE CASCADE;
ALTER TABLE public.tiktok_order_links DROP CONSTRAINT tiktok_order_links_order_id_fkey;
ALTER TABLE public.tiktok_order_links ADD CONSTRAINT tiktok_order_links_order_id_fkey FOREIGN KEY(order_id) REFERENCES public.orders(id) ON DELETE CASCADE;
ALTER TABLE public.tiktok_order_links ALTER COLUMN account_id DROP NOT NULL;
ALTER TABLE public.tiktok_order_links DROP CONSTRAINT tiktok_order_links_account_id_fkey;
ALTER TABLE public.tiktok_order_links ADD CONSTRAINT tiktok_order_links_account_id_fkey FOREIGN KEY(account_id) REFERENCES public.tiktok_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.tiktok_order_links ADD COLUMN display_name text NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public.tiktok_finish_order_link(p_state_hash text, p_account_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_order uuid; v_status text; v_proof text; v_account uuid; v_name text;
BEGIN
 SELECT order_id INTO v_order FROM public.tiktok_order_oauth_states WHERE state_hash=p_state_hash AND used_at IS NOT NULL AND expires_at>now();
 IF v_order IS NULL THEN RAISE EXCEPTION 'Invalid order linking session'; END IF;
 SELECT status::text,payment_screenshot INTO v_status,v_proof FROM public.orders WHERE id=v_order FOR UPDATE;
 IF v_status NOT IN ('awaiting_confirmation','confirmed') OR v_proof IS NULL OR length(v_proof)=0 THEN RAISE EXCEPTION 'Order not eligible for linking'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.order_items i JOIN public.products p ON p.id=i.product_id JOIN public.categories c ON c.id=p.category_id WHERE i.order_id=v_order AND c.slug='tiktok-coins') THEN RAISE EXCEPTION 'Not a TikTok recharge order'; END IF;
 SELECT display_name INTO v_name FROM public.tiktok_accounts WHERE id=p_account_id;
 IF v_name IS NULL THEN RAISE EXCEPTION 'Account missing'; END IF;
 INSERT INTO public.tiktok_order_links(order_id,account_id,display_name) VALUES(v_order,p_account_id,v_name) ON CONFLICT(order_id) DO NOTHING;
 SELECT account_id INTO v_account FROM public.tiktok_order_links WHERE order_id=v_order;
 IF v_account IS DISTINCT FROM p_account_id THEN RAISE EXCEPTION 'Order already linked to another account'; END IF;
 RETURN v_account;
END; $$;
REVOKE ALL ON FUNCTION public.tiktok_finish_order_link(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tiktok_finish_order_link(text,uuid) TO service_role;