-- Delete one Bybit account and all account-owned transaction/sync data atomically.
-- Called only by the authenticated admin server function through the service role.
create or replace function public.delete_bybit_account(p_account_id uuid)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_exists boolean;
begin
  if p_account_id is null then
    raise exception 'معرف حساب Bybit غير صالح';
  end if;

  perform 1
  from public.bybit_accounts
  where id = p_account_id
  for update;

  v_exists := found;
  if not v_exists then
    return false;
  end if;

  -- Remove restrictive transaction attachments before deleting ledger rows.
  delete from public.work_p2p_order_images
  where ledger_id in (
    select id from public.bybit_ledger where account_id = p_account_id
  );

  delete from public.work_p2p_shift_links
  where ledger_id in (
    select id from public.bybit_ledger where account_id = p_account_id
  );

  -- These account-owned tables are not configured for ON DELETE CASCADE.
  delete from public.bybit_reversal_audit where account_id = p_account_id;
  delete from public.bybit_reversal_cases where account_id = p_account_id;
  delete from public.bybit_ingest_fences where account_id = p_account_id;

  -- Account info, cards, card transactions, and ledger rows cascade from here.
  delete from public.bybit_accounts where id = p_account_id;

  return true;
end;
$$;

revoke all on function public.delete_bybit_account(uuid) from public;
grant execute on function public.delete_bybit_account(uuid) to service_role;
