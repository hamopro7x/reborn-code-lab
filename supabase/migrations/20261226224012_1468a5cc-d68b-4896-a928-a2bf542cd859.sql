CREATE FUNCTION public.list_payment_methods_public(p_country_code text DEFAULT NULL)
RETURNS TABLE(id uuid, name text, type text, icon text, country_code text, sort_order integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.name, m.type, m.icon, m.country_code, m.sort_order
  FROM public.payment_methods_public AS m
  WHERE p_country_code IS NULL OR m.country_code = p_country_code OR m.country_code IS NULL
  ORDER BY m.sort_order, m.id;
$$;
REVOKE ALL ON FUNCTION public.list_payment_methods_public(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_payment_methods_public(text) TO anon, authenticated, service_role;