import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeCanvas } from "qrcode.react";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Receipt,
  ShieldAlert,
  Snowflake,
  User,
  Wallet,
  XCircle,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { useRequireRole } from "@/lib/roles";
import { formatGHS } from "@/lib/mock-store";
import { signOut, type Guardian } from "@/lib/guardian-auth";
import { toast } from "sonner";
import { formatDate, formatTime, type StudentTx } from "@/lib/student-mock";
import {
  api,
  ApiError,
  formatGhsFromPesewas,
  type LedgerItem,
  type Paged,
  type VendorCharge,
} from "@/lib/api";
import { useWalletBalance, useWalletHistory } from "@/lib/wallet-data";
import { StepUpDialog, type StepUpRequest } from "@/components/StepUpDialog";

export const Route = createFileRoute("/student")({
  head: () => ({
    meta: [
      { title: "Student Dashboard — Student Pay" },
      {
        name: "description",
        content:
          "Check your Student Pay balance, pay vendors, withdraw cash at a Student Pay vendor and track transactions.",
      },
      { property: "og:title", content: "Student Dashboard — Student Pay" },
      {
        property: "og:description",
        content:
          "Balance, vendor payments, cash withdrawals, card status and transaction history for Student Pay students.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudentApp,
});

type Tab = "home" | "withdraw" | "transactions" | "profile";

function toStudentTx(i: LedgerItem): StudentTx {
  const isIn = i.amount > 0;
  return {
    id: i.id,
    ref: i.id.slice(0, 8).toUpperCase(),
    type: i.type === "CASH_OUT" ? "POS Withdrawal" : isIn ? "School Deposit" : "Vendor Payment",
    direction: isIn ? "in" : "out",
    amount: Math.abs(i.amount) / 100,
    at: new Date(i.createdAt).getTime(),
    status: "Successful",
    detail: i.description ?? undefined,
  };
}

/** Requests from vendors waiting for this student's PIN approval. */
function usePendingRequests(enabled: boolean) {
  return useQuery({
    queryKey: ["student-pending-charges"],
    enabled,
    queryFn: () => api<Paged<VendorCharge>>("/vendor-charges?status=PENDING&limit=10"),
    refetchInterval: 3000,
  });
}

function StudentApp() {
  const user = useRequireRole("student");

  const [tab, setTab] = useState<Tab>("home");
  const [showCard, setShowCard] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const balanceQ = useWalletBalance(user?.id);
  const historyQ = useWalletHistory(user?.id, 100);
  const pending = usePendingRequests(!!user && !!user.schoolApproved);
  const balance = (balanceQ.data?.balance ?? 0) / 100;
  const txs = useMemo(() => (historyQ.data?.items ?? []).map(toStudentTx), [historyQ.data]);
  const pendingCount = pending.data?.items.length ?? 0;

  if (!user) return null;
  const firstName = user.fullName.split(" ")[0];

  const balanceText = showBalance ? formatGHS(balance) : "GH₵ ••••••";

  function openWithdraw() {
    setShowCard(false);
    setTab("withdraw");
  }

  return (
    <div className="relative min-h-screen pb-28">
      <header className="mx-auto flex w-full max-w-md sm:max-w-lg lg:max-w-2xl items-center justify-between gap-3 px-4 pt-6 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Logo className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">Welcome, {firstName}</p>
            <p className="truncate font-mono text-[11px] text-muted-foreground">{user.email}</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Requests"
          onClick={() => (pendingCount ? openWithdraw() : toast("No new requests"))}
          className="relative flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
        >
          <Bell className="h-5 w-5" />
          {pendingCount > 0 && (
            <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-primary" />
          )}
        </button>
      </header>

      <main className="mx-auto w-full max-w-md sm:max-w-lg lg:max-w-2xl px-4 pt-5 sm:px-5">
        <StatusBanners user={user} />
        {showCard ? (
          <CardScreen user={user} onBack={() => setShowCard(false)} />
        ) : tab === "home" ? (
          <HomeScreen
            balanceText={balanceText}
            showBalance={showBalance}
            onToggleBalance={() => setShowBalance((s) => !s)}
            onWithdraw={openWithdraw}
            onCard={() => setShowCard(true)}
            txs={txs.slice(0, 4)}
            onSeeAll={() => setTab("transactions")}
            pendingCount={pendingCount}
          />
        ) : tab === "withdraw" ? (
          <PayScreen user={user} balance={balance} requests={pending.data?.items ?? []} />
        ) : tab === "transactions" ? (
          <TransactionsScreen txs={txs} />
        ) : (
          <ProfileScreen user={user} />
        )}
      </main>

      <StudentNav
        tab={tab}
        onChange={(t) => {
          setShowCard(false);
          setTab(t);
        }}
      />
    </div>
  );
}

function StatusBanners({ user }: { user: Guardian }) {
  const navigate = useNavigate();
  if (!user.schoolApproved) {
    return (
      <div className="mb-4 flex items-start gap-2 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-xs">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <p>
          Your school still needs to confirm you are a student. Until then your wallet cannot be
          topped up or used.
        </p>
      </div>
    );
  }
  if (!user.hasWalletPin) {
    return (
      <button
        type="button"
        onClick={() => navigate({ to: "/settings/change-pin" })}
        className="mb-4 flex w-full items-start gap-2 rounded-2xl border border-primary/40 bg-primary/10 p-3 text-left text-xs"
      >
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p>
          Set your 4-digit wallet PIN so you can approve payments and cash withdrawals. Tap here.
        </p>
      </button>
    );
  }
  return null;
}

/* ---------------- Home ---------------- */

function HomeScreen({
  balanceText,
  showBalance,
  onToggleBalance,
  onWithdraw,
  onCard,
  txs,
  onSeeAll,
  pendingCount,
}: {
  balanceText: string;
  showBalance: boolean;
  onToggleBalance: () => void;
  onWithdraw: () => void;
  onCard: () => void;
  txs: StudentTx[];
  onSeeAll: () => void;
  pendingCount: number;
}) {
  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {pendingCount > 0 && (
        <button
          type="button"
          onClick={onWithdraw}
          className="flex w-full items-center gap-3 rounded-2xl border border-primary bg-primary/10 p-4 text-left"
        >
          <Bell className="h-5 w-5 shrink-0 text-primary" />
          <span className="text-sm font-semibold">
            {pendingCount === 1
              ? "A vendor is waiting"
              : `${pendingCount} vendor requests are waiting`}{" "}
            for your approval
          </span>
        </button>
      )}
      <section className="rounded-3xl border border-border bg-gradient-primary p-5 text-primary-foreground shadow-glow sm:p-6">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium uppercase tracking-wide opacity-80">
            Available Balance
          </p>
          <button
            type="button"
            onClick={onToggleBalance}
            aria-label={showBalance ? "Hide balance" : "Show balance"}
            className="rounded-full bg-black/10 p-2"
          >
            {showBalance ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>
        </div>
        <p className="mt-2 font-mono text-[2rem] font-bold leading-tight sm:text-4xl">
          {balanceText}
        </p>
        <p className="mt-1 text-xs opacity-80">Student Pay wallet</p>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onWithdraw}
          className="flex flex-col items-start gap-2 rounded-2xl bg-primary p-4 text-left text-primary-foreground transition active:scale-[0.98]"
        >
          <Wallet className="h-6 w-6" />
          <span className="text-sm font-semibold">Pay / Withdraw</span>
          <span className="text-[11px] opacity-80">At a Student Pay vendor</span>
        </button>
        <button
          type="button"
          onClick={onCard}
          className="flex flex-col items-start gap-2 rounded-2xl border border-border bg-card p-4 text-left transition active:scale-[0.98]"
        >
          <CreditCard className="h-6 w-6 text-primary" />
          <span className="text-sm font-semibold">My Card</span>
          <span className="text-[11px] text-muted-foreground">View card status</span>
        </button>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Recent Transactions</h2>
          <button type="button" onClick={onSeeAll} className="text-xs text-primary hover:underline">
            See all
          </button>
        </div>
        <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {txs.map((t) => (
            <TxRow key={t.id} tx={t} />
          ))}
          {txs.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">No transactions yet</p>
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------------- Pay / Withdraw ---------------- */

/**
 * The student shows a one-time pay code to a Student Pay vendor. The vendor enters the
 * amount; the request appears here and the student approves it with their wallet PIN.
 * Cash withdrawals work the same way: the vendor hands over cash only after approval.
 */
function PayScreen({
  user,
  balance,
  requests,
}: {
  user: Guardian;
  balance: number;
  requests: VendorCharge[];
}) {
  const [code, setCode] = useState<{ code: string; qrPayload: string; expiresAt: string } | null>(
    null,
  );
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const secondsLeft = code
    ? Math.max(0, Math.floor((new Date(code.expiresAt).getTime() - now) / 1000))
    : 0;

  async function makeCode() {
    setLoading(true);
    try {
      setCode(await api("/pay-codes", { method: "POST" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create a pay code");
    } finally {
      setLoading(false);
    }
  }

  const blocked = !user.schoolApproved || !user.hasWalletPin;

  return (
    <div className="animate-in fade-in duration-300 space-y-5">
      <h1 className="font-display text-2xl font-bold">Pay or withdraw</h1>
      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="text-xs text-muted-foreground">Available balance</p>
        <p className="mt-1 font-mono text-2xl font-bold text-primary">{formatGHS(balance)}</p>
      </div>

      {requests.map((r) => (
        <ApproveRequest key={r.id} request={r} />
      ))}

      <div className="rounded-2xl border border-border bg-card p-4 text-center">
        <p className="text-sm font-semibold">Your pay code</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Show this to a Student Pay vendor. You will approve the amount here with your PIN.
        </p>
        {code && secondsLeft > 0 ? (
          <div className="mt-4 space-y-2">
            <div className="mx-auto inline-block rounded-xl bg-white p-3">
              <QRCodeCanvas value={code.qrPayload} size={180} />
            </div>
            <p className="font-mono text-2xl font-bold tracking-[0.3em]">{code.code}</p>
            <p className="text-xs text-muted-foreground">
              Works once · expires in {Math.floor(secondsLeft / 60)}:
              {String(secondsLeft % 60).padStart(2, "0")}
            </p>
          </div>
        ) : null}
        <button
          type="button"
          disabled={blocked || loading}
          onClick={makeCode}
          className="mt-4 w-full rounded-xl bg-primary py-3.5 font-semibold text-primary-foreground transition active:scale-[0.99] disabled:opacity-40"
        >
          {loading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin" />
          ) : code && secondsLeft > 0 ? (
            "New pay code"
          ) : (
            "Show pay code"
          )}
        </button>
      </div>

      <p className="text-center text-[11px] text-muted-foreground">
        Never tell anyone your PIN, not even a vendor. Only type it on your own phone.
      </p>
    </div>
  );
}

function ApproveRequest({ request }: { request: VendorCharge }) {
  const qc = useQueryClient();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | "approved" | "declined">(null);
  const isCash = request.kind === "CASH_OUT";

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["student-pending-charges"] });
    void qc.invalidateQueries({ queryKey: ["wallet"] });
    void qc.invalidateQueries({ queryKey: ["wallet-history"] });
  };

  async function approve(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) return toast.error("Enter your 4-digit PIN");
    setBusy(true);
    try {
      await api(`/vendor-charges/${request.id}/approve`, {
        method: "POST",
        body: { pin },
        idempotencyKey: true,
      });
      setDone("approved");
      toast.success(isCash ? "Approved. Collect your cash." : "Payment approved");
      refresh();
    } catch (err) {
      setPin("");
      const msg =
        err instanceof ApiError && err.code === "PIN_LOCKED"
          ? "Too many wrong PINs. Try again later."
          : err instanceof Error
            ? err.message
            : "Approval failed";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    setBusy(true);
    try {
      await api(`/vendor-charges/${request.id}/decline`, { method: "POST" });
      setDone("declined");
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not decline");
    } finally {
      setBusy(false);
    }
  }

  if (done) return null;

  return (
    <form
      onSubmit={approve}
      className="space-y-3 rounded-2xl border border-primary bg-primary/5 p-4"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">
        {isCash ? "Cash withdrawal request" : "Payment request"}
      </p>
      <dl className="space-y-2 text-sm">
        <Row label="Vendor" value={request.vendorBusinessName ?? "Student Pay vendor"} />
        <Row label="Amount" value={formatGhsFromPesewas(request.amount)} mono />
        {request.description ? <Row label="For" value={request.description} /> : null}
        <Row label="Reference" value={request.reference} mono />
      </dl>
      <input
        inputMode="numeric"
        type="password"
        maxLength={4}
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        placeholder="PIN"
        aria-label="Wallet PIN"
        className="input-field text-center font-mono tracking-[0.6em]"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={decline}
          disabled={busy}
          className="rounded-xl border border-border py-3 text-sm"
        >
          <XCircle className="mr-1 inline h-4 w-4" /> Decline
        </button>
        <button
          disabled={busy}
          className="rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          <CheckCircle2 className="mr-1 inline h-4 w-4" /> Approve
        </button>
      </div>
    </form>
  );
}

/* ---------------- Transactions ---------------- */

type Filter = "All" | "Deposits" | "Withdrawals" | "Payments";

function TransactionsScreen({ txs }: { txs: StudentTx[] }) {
  const [filter, setFilter] = useState<Filter>("All");
  const [selected, setSelected] = useState<StudentTx | null>(null);

  const list = useMemo(
    () =>
      txs.filter((t) =>
        filter === "All"
          ? true
          : filter === "Deposits"
            ? t.type === "School Deposit"
            : filter === "Withdrawals"
              ? t.type === "POS Withdrawal"
              : t.type === "Vendor Payment",
      ),
    [txs, filter],
  );

  return (
    <div className="animate-in fade-in duration-300 space-y-4">
      <h1 className="font-display text-2xl font-bold">Transactions</h1>
      <div className="flex flex-wrap gap-2">
        {(["All", "Deposits", "Withdrawals", "Payments"] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1 text-xs transition ${
              filter === f
                ? "border-primary bg-primary/15 text-primary"
                : "border-border bg-card text-muted-foreground hover:border-primary/50"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {list.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">No transactions</p>
        )}
        {list.map((t) => (
          <TxRow key={t.id} tx={t} onClick={() => setSelected(t)} />
        ))}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl border border-border bg-card p-5 sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-bold">{selected.type}</h2>
            <p
              className={`mt-1 font-mono text-2xl font-bold ${
                selected.direction === "in" ? "text-primary" : "text-foreground"
              }`}
            >
              {selected.direction === "in" ? "+" : "−"} {formatGHS(selected.amount)}
            </p>
            <dl className="mt-4 space-y-3 text-sm">
              <Row label="Date" value={formatDate(selected.at)} />
              <Row label="Time" value={formatTime(selected.at)} />
              <Row label="Status" value={selected.status} />
              <Row label="Reference" value={selected.ref} mono />
              {selected.detail && <Row label="Details" value={selected.detail} />}
            </dl>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="mt-5 w-full rounded-xl border border-border py-3 text-sm font-medium"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TxRow({ tx, onClick }: { tx: StudentTx; onClick?: () => void }) {
  const isIn = tx.direction === "in";
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-secondary/40 sm:p-4"
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          isIn ? "bg-primary/15 text-primary" : "bg-warning/15 text-warning"
        }`}
      >
        {isIn ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{tx.type}</span>
        <span className="block truncate text-[11px] text-muted-foreground">
          {formatDate(tx.at)} · {formatTime(tx.at)} · {tx.status}
        </span>
      </span>
      <span
        className={`shrink-0 font-mono text-[13px] font-semibold ${
          isIn ? "text-primary" : "text-foreground"
        }`}
      >
        {isIn ? "+" : "−"} {formatGHS(tx.amount)}
      </span>
    </button>
  );
}

/* ---------------- My Card ---------------- */

interface NfcCardInfo {
  id: string;
  last4: string;
  status: "ACTIVE" | "FROZEN" | "LOST" | "REVOKED";
  hasPin: boolean;
  dailyLimit: number | null;
  createdAt: string;
}

function CardScreen({ user, onBack }: { user: Guardian; onBack: () => void }) {
  const qc = useQueryClient();
  const [stepUpReq, setStepUpReq] = useState<StepUpRequest | null>(null);
  const cardsQ = useQuery({
    queryKey: ["cards", user.id],
    queryFn: () => api<NfcCardInfo[]>(`/cards/students/${user.id}`),
  });
  const card = cardsQ.data?.find((c) => c.status === "ACTIVE" || c.status === "FROZEN");
  const frozen = card?.status === "FROZEN";
  const reload = () => void qc.invalidateQueries({ queryKey: ["cards", user.id] });

  async function toggleFreeze() {
    if (!card) return;
    if (!frozen) {
      try {
        await api(`/cards/${card.id}/freeze`, { method: "POST" });
        toast.success("Card frozen");
        reload();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed");
      }
      return;
    }
    setStepUpReq({
      title: "Unfreeze card",
      needTotp: !!user.twoFactorEnabled,
      run: async (token) => {
        await api(`/cards/${card.id}/unfreeze`, { method: "POST", stepUpToken: token });
        toast.success("Card unfrozen");
        reload();
      },
    });
  }

  async function reportLost() {
    if (!card) return;
    try {
      await api(`/cards/${card.id}/report-lost`, { method: "POST" });
      toast.success("Card blocked. Ask your school for a new one.");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <div className="animate-in fade-in duration-300 space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>
      <h1 className="font-display text-2xl font-bold">My Card</h1>

      {!card ? (
        <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
          {cardsQ.isLoading
            ? "Loading…"
            : "You do not have a Student Pay card yet. Your school issues cards."}
        </p>
      ) : (
        <>
          <div
            className={`rounded-3xl border border-border p-5 shadow-card transition ${
              frozen ? "bg-secondary opacity-70" : "bg-gradient-primary text-primary-foreground"
            }`}
          >
            <div className="flex items-start justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide opacity-80">
                Student Pay
              </span>
              <CreditCard className="h-6 w-6 opacity-80" />
            </div>
            <p className="mt-8 font-mono text-lg tracking-widest">•••• •••• {card.last4}</p>
            <div className="mt-5 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{user.fullName}</p>
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-sm">
            <Row label="Card status" value={frozen ? "Frozen" : "Active"} />
            <Row
              label="Daily limit"
              value={card.dailyLimit === null ? "No limit" : formatGhsFromPesewas(card.dailyLimit)}
              mono
            />
            <Row label="Card PIN" value={card.hasPin ? "Set" : "Not set"} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={toggleFreeze}
              className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-3 text-sm font-medium"
            >
              <Snowflake className="h-4 w-4 text-primary" />
              {frozen ? "Unfreeze Card" : "Freeze Card"}
            </button>
            <button
              type="button"
              onClick={reportLost}
              className="flex items-center justify-center gap-2 rounded-xl border border-destructive/40 bg-card py-3 text-sm font-medium text-destructive"
            >
              <Lock className="h-4 w-4" /> Report lost
            </button>
          </div>
        </>
      )}
      <StepUpDialog request={stepUpReq} onClose={() => setStepUpReq(null)} />
    </div>
  );
}

/* ---------------- Profile ---------------- */

function ProfileScreen({ user }: { user: Guardian }) {
  const initials = user.fullName
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");

  return (
    <div className="animate-in fade-in duration-300 space-y-5">
      <h1 className="font-display text-2xl font-bold">Profile</h1>

      <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-primary font-display text-lg font-bold text-primary-foreground">
          {initials}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold">{user.fullName}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-sm">
        <Row label="School approval" value={user.schoolApproved ? "Approved" : "Waiting"} />
        <Row label="Phone" value={user.phone || "—"} />
        <Row label="Email" value={user.email} />
      </div>

      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        <ActionRow
          icon={KeyRound}
          label={user.hasWalletPin ? "Change wallet PIN" : "Set wallet PIN"}
          to="/settings/change-pin"
        />
        <ActionRow icon={Link2} label="Link a parent" to="/settings/school" />
        <ActionRow icon={Lock} label="Change password" to="/settings/change-password" />
      </div>

      <button
        type="button"
        onClick={async () => {
          await signOut();
          toast.success("Signed out");
        }}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-destructive/40 py-3 text-sm font-medium text-destructive"
      >
        <LogOut className="h-4 w-4" /> Logout
      </button>
    </div>
  );
}

function ActionRow({
  icon: Icon,
  label,
  to,
}: {
  icon: typeof Bell;
  label: string;
  to: "/settings/change-pin" | "/settings/school" | "/settings/change-password";
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate({ to })}
      className="flex w-full items-center gap-3 p-4 text-left text-sm transition hover:bg-secondary/40"
    >
      <Icon className="h-4 w-4 shrink-0 text-primary" />
      <span className="flex-1">{label}</span>
      <span className="text-muted-foreground">›</span>
    </button>
  );
}

/* ---------------- Shared ---------------- */

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={`min-w-0 text-right font-medium ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}

const NAV = [
  { id: "home", label: "Home", icon: Home },
  { id: "withdraw", label: "Pay", icon: Wallet },
  { id: "transactions", label: "Transactions", icon: Receipt },
  { id: "profile", label: "Profile", icon: User },
] as const;

function StudentNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex w-full max-w-md sm:max-w-lg lg:max-w-2xl items-stretch justify-between gap-1 px-2 py-2 sm:px-4">
        {NAV.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
                active ? "text-primary" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="w-full truncate text-center">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
