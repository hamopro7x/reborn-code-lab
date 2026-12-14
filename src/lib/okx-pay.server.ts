import {
  OKX_PAY_TOKENS,
  XLAYER_CHAIN_ID,
  normalizeOkxPayAddress,
  okxPayBalanceCalldata,
  okxPayTokenAmount,
  type OkxPayBalance,
} from "./okx-pay";

const RPC_URLS = ["https://xlayerrpc.okx.com", "https://rpc.xlayer.tech"] as const;
const settingKey = (accountId: string) => `okx-pay-address:${accountId}`;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export async function getStoredOkxPayAddress(accountId: string): Promise<string | null> {
  const db = await admin();
  const { data, error } = await db.from("site_settings").select("value").eq("key", settingKey(accountId)).maybeSingle();
  if (error) throw new Error("okx_pay_address_read_failed");
  return normalizeOkxPayAddress(data?.value?.address);
}

export async function setStoredOkxPayAddress(accountId: string, input: string): Promise<string> {
  const address = normalizeOkxPayAddress(input);
  if (!address) throw new Error("عنوان OKX Pay غير صالح");
  const db = await admin();
  const { data: account, error: accountError } = await db.from("bybit_accounts").select("provider").eq("id", accountId).maybeSingle();
  if (accountError || account?.provider !== "okx") throw new Error("حساب OKX غير موجود");
  const { error } = await db.from("site_settings").upsert({ key: settingKey(accountId), value: { address } }, { onConflict: "key" });
  if (error) throw new Error("okx_pay_address_save_failed");
  return address;
}

type RpcReply = { id?: number; result?: unknown; error?: { message?: string } };

async function requestPayRpc(address: string, rpcUrl: string): Promise<OkxPayBalance> {
  const calls = [
    { id: 1, method: "eth_chainId", params: [] },
    ...OKX_PAY_TOKENS.flatMap((token, index) => [
      { id: 10 + index * 2, method: "eth_call", params: [{ to: token.contract, data: okxPayBalanceCalldata(address) }, "latest"] },
      { id: 11 + index * 2, method: "eth_call", params: [{ to: token.contract, data: "0x313ce567" }, "latest"] },
    ]),
  ];
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(calls.map((call) => ({ jsonrpc: "2.0", ...call }))),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error("xlayer_rpc_http_failed");
  const payload = await res.json() as RpcReply[] | RpcReply;
  const replies = Array.isArray(payload) ? payload : [payload];
  const byId = new Map(replies.map((reply) => [reply.id, reply]));
  if (byId.get(1)?.result !== XLAYER_CHAIN_ID) throw new Error("xlayer_wrong_chain");
  const coins = OKX_PAY_TOKENS.map((token, index) => {
    const balanceReply = byId.get(10 + index * 2);
    const decimalsReply = byId.get(11 + index * 2);
    if (balanceReply?.error || decimalsReply?.error) throw new Error("xlayer_token_read_failed");
    const amount = okxPayTokenAmount(balanceReply?.result, decimalsReply?.result);
    if (amount === null) throw new Error("xlayer_token_decode_failed");
    return { coin: token.coin, amount, usd: amount };
  }).filter((coin) => coin.amount > 0);
  return {
    address,
    coins,
    totalUsd: coins.reduce((sum, coin) => sum + coin.usd, 0),
    failed: null,
  };
}

/** Reads only public blockchain state; no exchange key or wallet secret is used. */
export async function fetchOkxPayBalance(addressInput: string): Promise<OkxPayBalance> {
  const address = normalizeOkxPayAddress(addressInput);
  if (!address) throw new Error("عنوان OKX Pay غير صالح");
  let lastError: unknown;
  for (const rpcUrl of RPC_URLS) {
    try {
      return await requestPayRpc(address, rpcUrl);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("xlayer_rpc_failed");
}

export async function getOkxPayBalance(accountId: string): Promise<OkxPayBalance> {
  // A Pay failure (stored address or chain read) must never hide the exchange balance.
  let address: string | null = null;
  try {
    address = await getStoredOkxPayAddress(accountId);
    if (!address) return { address: null, coins: [], totalUsd: 0, failed: null };
    return await fetchOkxPayBalance(address);
  } catch {
    return { address, coins: [], totalUsd: 0, failed: "تعذر قراءة Pay من X Layer؛ الإجمالي الحالي لا يشمل Pay." };
  }
}
