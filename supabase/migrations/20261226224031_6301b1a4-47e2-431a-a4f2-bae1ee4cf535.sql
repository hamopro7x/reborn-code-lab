REVOKE ALL ON FUNCTION public.list_payment_methods_public(text) FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.list_payment_methods_public(text) SECURITY INVOKER;
GRANT EXECUTE ON FUNCTION public.list_payment_methods_public(text) TO service_role;