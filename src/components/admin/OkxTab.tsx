import { useEffect, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Plus, RefreshCw, Trash2, Pencil, Wallet, ChevronLeft, Link2 } from "lucide-react";
import {
  listOkxAccounts, addOkxAccount, removeOkxAccount, renameOkxAccount, getOkxBalances, getOkxMovements, setOkxPayAddress,
} from "@/lib/okx.functions";
import { AssetTable, Chip, CoinLogo, Field } from "@/components/admin/BybitTab";
import { useAdminBack } from "@/components/admin/back-nav";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OkxHistoryTable } from "./OkxHistoryTable";

type OkxAccountRow = { id: string; name: string; uid: string | null; sortOrder: number };

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function OkxTab({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listOkxAccounts);
  const addFn = useServerFn(addOkxAccount);
  const removeFn = useServerFn(removeOkxAccount);
  const renameFn = useServerFn(renameOkxAccount);
  const [selected, setSelected] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addError, setAddError] = useState<{ message: string } | null>(null);
  const [renameTarget, setRenameTarget] = useState<OkxAccountRow | null>(null);

  const accounts = useQuery({ queryKey: ["okx-accounts"], queryFn: () => listFn() });
  const list = ((accounts.data as any)?.accounts ?? []) as OkxAccountRow[];

  const addAccount = useMutation({
    mutationFn: (data: { apiKey: string; apiSecret: string; passphrase: string; name: string }) => addFn({ data }),
    // Clear the previous attempt's error so a stale message is never mistaken for the new result.
    onMutate: () => setAddError(null),
    onSuccess: (res: any) => {
      if (res?.ok === false) {
        setAddError({ message: res.error || "تعذر ربط الحساب" });
        return;
      }
      setAddError(null);
      setAddOpen(false);
      toast.success("تمت إضافة حساب OKX");
      qc.invalidateQueries({ queryKey: ["okx-accounts"] });
    },
    onError: (e: any) => setAddError({ message: e?.message || "تعذر ربط الحساب" }),
  });
  const removeAccount = useMutation({
    mutationFn: (id: string) => removeFn({ data: { id } }),
    onSuccess: () => {
      toast.success("تم حذف الحساب");
      qc.invalidateQueries({ queryKey: ["okx-accounts"] });
    },
    onError: (e: any) => toast.error(e?.message || "فشل حذف الحساب"),
  });
  const rename = useMutation({
    mutationFn: (d: { id: string; name: string }) => renameFn({ data: d }),
    onSuccess: () => {
      toast.success("تم حفظ الاسم");
      setRenameTarget(null);
      qc.invalidateQueries({ queryKey: ["okx-accounts"] });
    },
    onError: (e: any) => toast.error(e?.message || "فشل الحفظ"),
  });

  const current = list.find((a) => a.id === selected) ?? null;
  useAdminBack(current ? () => setSelected(null) : null, [!!current]);

  if (current) return <OkxAccountView account={current} isAdmin={isAdmin} onBack={() => setSelected(null)} />;

  return (
    <div className="space-y-4 text-right" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary">
            <Wallet className="size-5" />
          </span>
          <div>
            <h2 className="text-base font-black">حسابات OKX</h2>
            <div className="text-[11px] text-muted-foreground">
              {accounts.isLoading ? "جاري التحميل…" : `${list.length} حساب مرتبط`}
            </div>
          </div>
        </div>
        {isAdmin && (
          <Button size="sm" className="rounded-xl" onClick={() => setAddOpen(true)}>
            <Plus className="ml-1 size-4" />إضافة حساب
          </Button>
        )}
      </div>

      {accounts.isLoading ? (
        <div className="flex justify-center p-10"><Loader2 className="size-6 animate-spin" /></div>
      ) : !list.length ? (
        <div className="rounded-3xl border border-border/60 bg-card/60 p-8 text-center text-sm text-muted-foreground">
          لا توجد حسابات OKX مربوطة بعد{isAdmin ? " — أضف حساب بمفتاح API (قراءة فقط)." : "."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {list.map((a, i) => (
            <OkxAccountCard
              key={a.id}
              account={a}
              index={i}
              isAdmin={isAdmin}
              onOpen={() => setSelected(a.id)}
              onRename={() => setRenameTarget(a)}
              onDelete={() => {
                if (window.confirm(`حذف ${a.name}؟`)) removeAccount.mutate(a.id);
              }}
            />
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        التحويلات الداخلية والسحب والإيداع بتنزل في السجل المركزي وبتتربط بشفت الموظف المفتوح زي Bybit بالظبط.
      </p>

      <AddOkxDialog
        open={addOpen}
        busy={addAccount.isPending}
        error={addError}
        onClose={() => { setAddOpen(false); setAddError(null); }}
        onSubmit={(d) => addAccount.mutate(d)}
      />
      <RenameDialog
        account={renameTarget}
        busy={rename.isPending}
        onClose={() => setRenameTarget(null)}
        onSubmit={(name) => renameTarget && rename.mutate({ id: renameTarget.id, name })}
      />
    </div>
  );
}

function OkxAccountCard({
  account, index, isAdmin, onOpen, onRename, onDelete,
}: {
  account: OkxAccountRow;
  index: number;
  isAdmin: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const balFn = useServerFn(getOkxBalances);
  const q = useQuery({
    queryKey: ["okx-balances", account.id],
    queryFn: () => balFn({ data: { accountId: account.id } }),
    staleTime: 60_000,
  });
  const d = (q.data as any) ?? {};
  const coins = (d.coins ?? []) as { coin: string; total: number }[];
  const no = account.sortOrder > 0 ? account.sortOrder : index + 1;
  return (
    <article className="rounded-3xl border border-border/60 bg-card/70 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-full border-2 border-primary text-lg font-black tabular-nums text-primary">
            {no}
          </span>
          <div>
            <div className="font-black">{account.name}</div>
            {account.uid && <div className="text-[11px] text-muted-foreground" dir="ltr">UID {account.uid}</div>}
          </div>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="size-8 rounded-lg" onClick={onRename} aria-label="تعديل الاسم">
              <Pencil className="size-4" />
            </Button>
            <Button variant="ghost" size="icon" className="size-8 rounded-lg text-destructive" onClick={onDelete} aria-label="حذف الحساب">
              <Trash2 className="size-4" />
            </Button>
          </div>
        )}
      </div>
      <div className="mt-4 rounded-2xl border border-border/60 bg-background/60 p-4">
        {q.isLoading ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : d.failed || q.error ? (
          <div className="text-xs text-destructive">{d.failed || "تعذر تحميل الرصيد، حاول تاني."}</div>
        ) : (
          <div className="space-y-2 min-w-0">
            <div className="text-xs text-muted-foreground">القيمة الإجمالية المقدّرة</div>
            <div dir="ltr" className="text-3xl font-black tabular-nums break-all">{usd(Number(d.totalUsd ?? 0))}</div>
            {d.pay?.address && <div className="text-[11px] text-muted-foreground">Pay على X Layer: {usd(Number(d.pay.totalUsd ?? 0))}</div>}
            {d.pay?.failed && <div className="text-[11px] text-destructive">{d.pay.failed}</div>}
            {coins.length ? coins.map((coin) => (
              <div key={coin.coin} dir="ltr" className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground">
                <span className="shrink-0"><CoinLogo coin={coin.coin} /></span>
                <span className="shrink-0">{coin.coin}</span>
                <span className="min-w-0 break-all tabular-nums">{Number(coin.total).toLocaleString("en-US", { maximumFractionDigits: 8 })}</span>
              </div>
            )) : <div className="text-xs text-muted-foreground">لا يوجد رصيد</div>}
          </div>
        )}
      </div>
      <Button variant="secondary" className="mt-4 w-full rounded-xl" onClick={onOpen}>
        فتح الحساب <ChevronLeft className="mr-1 size-4" />
      </Button>
    </article>
  );
}

const OKX_WALLETS: Record<string, string> = { funding: "التمويل", trading: "التداول", classic: "الكلاسيكي", earn: "الأرباح" };

/** The per-wallet split OKX returns to the API key, so a gap with the app is traceable. */
function OkxOverviewLine({ overview }: { overview: { total: number; parts: { name: string; usd: number }[] } | null }) {
  if (!overview) {
    return <div className="mt-1 text-[11px] text-muted-foreground">OKX ما رجّعتش الإجمالي الرسمي؛ الرقم ده مجموع محفظتي التمويل والتداول.</div>;
  }
  return (
    <div className="mt-1 text-[11px] text-muted-foreground">
      اللي OKX بترجّعه للمفتاح:{" "}
      {overview.parts.length
        ? overview.parts.map((part) => `${OKX_WALLETS[part.name] ?? part.name} ${usd(part.usd)}`).join(" · ")
        : usd(overview.total)}
    </div>
  );
}

function OkxAccountView({ account, isAdmin, onBack }: { account: OkxAccountRow; isAdmin: boolean; onBack: () => void }) {
  const qc = useQueryClient();
  const balFn = useServerFn(getOkxBalances);
  const movFn = useServerFn(getOkxMovements);
  const payFn = useServerFn(setOkxPayAddress);
  const [payOpen, setPayOpen] = useState(false);
  const [tab, setTab] = useState<"internal" | "onchain" | "funding" | "bills" | "orders">("internal");
  const bal = useQuery({ queryKey: ["okx-balances", account.id], queryFn: () => balFn({ data: { accountId: account.id } }) });
  const mov = useQuery({
    queryKey: ["okx-movements", account.id],
    queryFn: () => movFn({ data: { accountId: account.id } }),
    refetchInterval: 30_000,
  });
  const savePay = useMutation({
    mutationFn: (address: string) => payFn({ data: { accountId: account.id, address } }),
    onSuccess: () => {
      setPayOpen(false);
      toast.success("تم ربط OKX Pay");
      qc.invalidateQueries({ queryKey: ["okx-balances", account.id] });
    },
    onError: (e: any) => toast.error(e?.message || "تعذر حفظ عنوان Pay"),
  });
  const m = (mov.data as any) ?? {};
  const pay = (bal.data as any)?.pay as { address: string | null; totalUsd: number; failed: string | null } | undefined;
  const internalQ = { isLoading: mov.isLoading, data: m.internal };
  const onchainQ = { isLoading: mov.isLoading, data: m.onchain };
  const coins = (((bal.data as any)?.coins ?? []) as any[]);
  const failed = (bal.data as any)?.failed || m.failed || (bal.error || mov.error ? "تعذر تحميل البيانات، حاول تاني." : null);

  function refresh() {
    qc.invalidateQueries({ queryKey: ["okx-balances", account.id] });
    qc.invalidateQueries({ queryKey: ["okx-movements", account.id] });
    qc.invalidateQueries({ queryKey: ["okx-history", account.id] });
  }

  return (
    <div className="space-y-4 text-right" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="rounded-xl" onClick={onBack}>رجوع</Button>
          <h2 className="text-sm font-black">{account.name}</h2>
        </div>
        <Button variant="outline" size="icon" className="rounded-xl" onClick={refresh} aria-label="تحديث">
          <RefreshCw className={`size-4 ${bal.isFetching || mov.isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {failed && (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive">
          تعذر جلب البيانات من OKX: {failed}
        </div>
      )}

      <div className="rounded-2xl border border-border/60 bg-card/70 p-4">
        {!bal.isLoading && !(bal.data as any)?.failed && !bal.error && <div className="mb-3">
          <div className="text-xs text-muted-foreground">القيمة الإجمالية المقدّرة</div>
          <div dir="ltr" className="text-3xl font-black tabular-nums break-all">{usd(Number((bal.data as any)?.totalUsd ?? 0))}</div>
          <OkxOverviewLine overview={(bal.data as any)?.overview ?? null} />
          {pay?.address && <div className="mt-1 text-[11px] text-muted-foreground">Pay على X Layer: {usd(pay.totalUsd)}</div>}
          {pay?.failed && <div className="mt-2 text-[11px] text-destructive">{pay.failed}</div>}
          {isAdmin && <Button variant="outline" size="sm" className="mt-3 rounded-xl" onClick={() => setPayOpen(true)}>
            <Link2 className="ml-1 size-4" />{pay?.address ? "تغيير عنوان Pay" : "ربط OKX Pay"}
          </Button>}
        </div>}
        {bal.isLoading ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : !coins.length ? (
          <div className="text-xs text-muted-foreground">لا يوجد رصيد</div>
        ) : (
          <div className="flex flex-wrap items-stretch gap-3">
            {coins.map((c) => (
              <div key={c.coin} className="inline-flex flex-col gap-1 rounded-xl border border-border/60 bg-background/60 p-3">
                <div dir="ltr" className="flex min-w-0 flex-wrap items-center gap-2">
                  <CoinLogo coin={c.coin} />
                  <span className="text-sm font-bold text-muted-foreground">{c.coin}</span>
                  <span className="min-w-0 break-all text-3xl font-black tabular-nums">
                    {Number(c.total).toLocaleString("en-US", { maximumFractionDigits: 8 })}
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  التمويل {Number(c.funding).toLocaleString("en-US", { maximumFractionDigits: 8 })} · التداول {Number(c.trading).toLocaleString("en-US", { maximumFractionDigits: 8 })}
                  {Number(c.pay ?? 0) > 0 ? ` · Pay ${Number(c.pay).toLocaleString("en-US", { maximumFractionDigits: 8 })}` : ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-start gap-2">
        <Chip active={tab === "internal"} onClick={() => setTab("internal")}>السحب والإيداع الداخلي</Chip>
        <Chip active={tab === "onchain"} onClick={() => setTab("onchain")}>السحب والإيداع الخارجي</Chip>
        <Chip active={tab === "funding"} onClick={() => setTab("funding")}>سجل التمويل</Chip>
        <Chip active={tab === "bills"} onClick={() => setTab("bills")}>سجل التداول</Chip>
        <Chip active={tab === "orders"} onClick={() => setTab("orders")}>طلبات التداول</Chip>
      </div>
      {(tab === "internal" || tab === "onchain") && <div className="text-xs text-muted-foreground">الدورة الحالية · {((tab === "internal" ? m.internal : m.onchain)?.deposits?.length ?? 0)} إيداع · {((tab === "internal" ? m.internal : m.onchain)?.withdrawals?.length ?? 0)} سحب</div>}
      {tab === "internal" && !failed && <AssetTable q={internalQ} title="" inChip="إيداع" outChip="سحب" showAddress hideChain />}
      {tab === "onchain" && !failed && <AssetTable q={onchainQ} title="" icon inChip="الاستلام" outChip="التحويل على السلسلة" showAddress={false} hideFeeOnDeposit />}
      {(tab === "funding" || tab === "bills" || tab === "orders") && <OkxHistoryTable key={`${account.id}:${tab}`} accountId={account.id} kind={tab} />}
      <OkxPayDialog
        open={payOpen}
        address={pay?.address ?? ""}
        busy={savePay.isPending}
        onClose={() => setPayOpen(false)}
        onSubmit={(address) => savePay.mutate(address)}
      />
    </div>
  );
}

function OkxPayDialog({
  open, address, busy, onClose, onSubmit,
}: {
  open: boolean;
  address: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (address: string) => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) { setValue(address); setError(""); }
  }, [open, address]);

  function submit() {
    const normalized = value.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(normalized)) {
      setError("اكتب عنوان X Layer كاملًا؛ يبدأ بـ 0x ومعاه 40 حرف أو رقم.");
      return;
    }
    onSubmit(normalized);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md text-right" dir="rtl">
        <DialogHeader><DialogTitle>ربط OKX Pay</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pr-5 text-xs leading-6 text-muted-foreground">
            <li>افتح Pay في تطبيق OKX واضغط Add.</li>
            <li>اختار Receive crypto ثم USDT أو USDC أو USDG.</li>
            <li>اختار شبكة X Layer واضغط Generate onchain deposit wallet address.</li>
            <li>انسخ العنوان اللي يبدأ بـ 0x والصقه هنا.</li>
          </ol>
          <Field label="عنوان Pay على X Layer" error={error}>
            <Input dir="ltr" placeholder="0x..." value={value} onChange={(e) => setValue(e.target.value)} autoCapitalize="off" autoCorrect="off" />
          </Field>
          <p className="text-[11px] leading-5 text-muted-foreground">
            العنوان العام للقراءة بس؛ ما تكتبش Passkey أو Seed Phrase أو أي كلمة سر. هيتم حساب USDT وUSDC وUSDG على X Layer وإضافتهم لإجمالي الحساب.
          </p>
          <Button className="w-full rounded-xl" disabled={busy} onClick={submit}>
            {busy ? <Loader2 className="ml-1 size-4 animate-spin" /> : <Link2 className="ml-1 size-4" />}حفظ وقراءة الرصيد
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddOkxDialog({
  open, onClose, onSubmit, busy, error,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (d: { apiKey: string; apiSecret: string; passphrase: string; name: string }) => void;
  busy: boolean;
  error?: { message: string } | null;
}) {
  const [name, setName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) { setName(""); setApiKey(""); setApiSecret(""); setPassphrase(""); setErrors({}); }
  }, [open]);

  function submit() {
    const e: Record<string, string> = {};
    if (apiKey.trim().length < 8) e.apiKey = "مفتاح API مطلوب";
    if (apiSecret.trim().length < 8) e.apiSecret = "Secret Key مطلوب";
    if (!passphrase) e.passphrase = "الـ Passphrase مطلوبة";
    setErrors(e);
    if (Object.keys(e).length) return;
    onSubmit({ apiKey: apiKey.trim(), apiSecret: apiSecret.trim(), passphrase, name: name.trim() });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md text-right" dir="rtl">
        <DialogHeader>
          <DialogTitle>إضافة حساب OKX</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="اسم الحساب">
            <Input placeholder="مثال: OKX الرئيسي" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </Field>
          <Field label="API Key" error={errors.apiKey}>
            <Input dir="ltr" placeholder="API Key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
          </Field>
          <Field label="Secret Key" error={errors.apiSecret}>
            <Input dir="ltr" type="password" placeholder="Secret Key" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} />
          </Field>
          <Field label="Passphrase" error={errors.passphrase}>
            <Input dir="ltr" type="password" placeholder="Passphrase" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
          </Field>
          <p className="text-[11px] text-muted-foreground">
            اعمل المفتاح من OKX ← API بصلاحية <b>Read</b> بس. لو سبت الاسم فاضي هيتكتب الـ UID أوتوماتيك.
          </p>
          {error && (
            <div className="space-y-1 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[11px] text-destructive">
              <div>{error.message}</div>
            </div>
          )}
          <Button className="w-full rounded-xl" disabled={busy} onClick={submit}>
            {busy ? <Loader2 className="ml-1 size-4 animate-spin" /> : null} ربط الحساب
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RenameDialog({
  account, busy, onClose, onSubmit,
}: { account: OkxAccountRow | null; busy: boolean; onClose: () => void; onSubmit: (name: string) => void }) {
  const [name, setName] = useState("");
  useEffect(() => setName(account?.name ?? ""), [account]);
  return (
    <Dialog open={Boolean(account)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm text-right" dir="rtl">
        <DialogHeader>
          <DialogTitle>تعديل اسم الحساب</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <Button className="w-full rounded-xl" disabled={busy || !name.trim()} onClick={() => onSubmit(name.trim())}>
            {busy ? <Loader2 className="ml-1 size-4 animate-spin" /> : null} حفظ
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
