-- Keep private credential tables inaccessible to API client roles.
-- SECURITY DEFINER RPCs owned by postgres continue to access these tables.
REVOKE USAGE ON SCHEMA private FROM authenticated;
REVOKE USAGE ON SCHEMA private FROM anon;

ALTER TABLE private.bybit_account_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.integration_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.signup_allowlist ENABLE ROW LEVEL SECURITY;
