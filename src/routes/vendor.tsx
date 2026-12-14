import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Logo } from "@/components/Logo";
import { useRequireRole } from "@/lib/roles";
import { signOut, updateProfileFull } from "@/lib/guardian-auth";
import {
  api,
  ApiError,
  formatGhsFromPesewas,
  LEDGER_LABEL,
  newIdempotencyKey,
  toPesewas,
  type LedgerItem,
  type Paged,
  type Payout,
  type VendorCharge,
  type VendorInfo,
} from "@/lib/api";
import {
  LogOut,
  Store,
  ScanLine,
  ShieldCheck,
  Wallet,
  Banknote,
  History,
  UserIcon,
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  ArrowUpFromLine,
  Save,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/vendor")({
  head: () => ({
    meta: [
      { title: "Vendor Dashboard — StudentPay" },
      {
        name: "description",
        content: "Charge students, give cash withdrawals and request payouts.",
      },
    ],
  }),
  component: VendorDashboard,
});

type Tab = "scan" | "withdraw" | "payouts" | "history" | "profile";

const PROVIDER_LABEL = { MTN: "MTN MoMo", VOD: "Telecel Cash", ATL: "AirtelTigo Money" } as const;

function useVendorInfo(enabled: boolean) {
  return useQuery({
    queryKey: ["vendor-me"],
    enabled,
    queryFn: () => api<VendorInfo>("/vendors/me"),
    refetchInterval: 30_000,
  });
}

function VendorDashboard() {
  const user = useRequireRole("vendor");
  const [tab, setTab] = useState<Tab>("scan");
  const info = useVendorInfo(!!user);
  const history = useQuery({
    queryKey: ["vendor-history"],
    enabled: !!user,
    queryFn: () => api<Paged<LedgerItem>>("/vendors/me/transactions?limit=100"),
    refetchInterval: 30_000,
  });
  if (!user) return null;

  const v = info.data;
  const cashOut = v?.cashOutEnabled ?? user.cashOutEnabled ?? false;

  return (
    <div className="min-h-screen pb-24">
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-6">
        <Logo />
        <button
          onClick={async () => {
            await signOut();
            toast.success("Signed out");
          }}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <LogOut className="h-4 w-4 shrink-0" /> <span className="hidden sm:inline">Sign out</span>
        </button>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 sm:space-y-6 sm:px-6">
        {/* Header card */}
        <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">
                Vendor / Agent · <span className="font-mono">{user.vendorId}</span>
              </p>
              <h1 className="truncate text-lg font-semibold">
                {v?.businessName || user.businessName || user.fullName}
              </h1>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat
              label="Balance owed to you"
              value={v ? formatGhsFromPesewas(v.balance) : "…"}
              accent
            />
            <Stat
              label="Payouts in progress"
              value={v ? formatGhsFromPesewas(v.pendingPayouts) : "…"}
            />
            <Stat label="Transactions" value={String(history.data?.items.length ?? 0)} />
          </div>
        </section>

        {/* Tabs */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          <TabBtn
            active={tab === "scan"}
            onClick={() => setTab("scan")}
            icon={<ScanLine className="h-3.5 w-3.5" />}
          >
            Scan / Charge
          </TabBtn>
          {cashOut && (
            <TabBtn
              active={tab === "withdraw"}
              onClick={() => setTab("withdraw")}
              icon={<ArrowUpFromLine className="h-3.5 w-3.5" />}
            >
              Cash withdrawals
            </TabBtn>
          )}
          <TabBtn
            active={tab === "payouts"}
            onClick={() => setTab("payouts")}
            icon={<Wallet className="h-3.5 w-3.5" />}
          >
            Payouts
          </TabBtn>
          <TabBtn
            active={tab === "history"}
            onClick={() => setTab("history")}
            icon={<History className="h-3.5 w-3.5" />}
          >
            History
          </TabBtn>
          <TabBtn
            active={tab === "profile"}
            onClick={() => setTab("profile")}
            icon={<UserIcon className="h-3.5 w-3.5" />}
          >
            Profile
          </TabBtn>
        </div>

        {tab === "scan" && <ChargePanel />}
        {tab === "withdraw" && cashOut && <PosWithdrawalsPanel />}
        {tab === "payouts" && <PayoutsPanel info={v} />}
        {tab === "history" && (
          <HistoryPanel items={history.data?.items ?? []} loading={history.isLoading} />
        )}
        {tab === "profile" && <ProfilePanel info={v} />}
      </main>
    </div>
  );
}

/* ---------------- shared ui ---------------- */

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-background/40 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${accent ? "text-primary" : ""}`}>{value}</p>
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function Card({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <h2 className="font-semibold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

/* ---------------- QR scanner (BarcodeDetector w/ manual fallback) ---------------- */

function QRScanner({ onDecoded }: { onDecoded: (text: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stop = () => {
    setScanning(false);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const start = async () => {
    setError(null);
    // @ts-expect-error BarcodeDetector may not be typed
    if (typeof window.BarcodeDetector === "undefined") {
      setError(
        "Live scanning isn't supported on this device. Type the student's pay code below instead.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      // @ts-expect-error BarcodeDetector may not be typed
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      setScanning(true);
      const tick = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes && codes.length > 0) {
            const raw = codes[0].rawValue as string;
            stop();
            onDecoded(raw);
            return;
          }
        } catch {
          // ignore per-frame errors
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Camera unavailable");
    }
  };

  useEffect(() => () => stop(), []);

  return (
    <div className="space-y-3">
      <div className="relative aspect-square w-full max-w-xs mx-auto overflow-hidden rounded-2xl border border-border bg-black/60">
        <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
        {!scanning && (
          <div className="absolute inset-0 flex items-center justify-center text-center text-xs text-muted-foreground px-4">
            Point the camera at the student's StudentPay pay code
          </div>
        )}
        {scanning && (
          <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-primary/70" />
        )}
      </div>
      <div className="flex justify-center gap-2">
        {!scanning ? (
          <button
            onClick={start}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-glow"
          >
            <Camera className="h-4 w-4" /> Start scanner
          </button>
        ) : (
          <button
            onClick={stop}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm"
          >
            <CameraOff className="h-4 w-4" /> Stop
          </button>
        )}
      </div>
      {error && <p className="text-center text-xs text-destructive">{error}</p>}
    </div>
  );
}

function parsePayCode(text: string): string | null {
  const raw = text
    .trim()
    .toUpperCase()
    .replace(/^STUDENTPAY:PAY:/, "");
  return /^[A-Z0-9]{8}$/.test(raw) ? raw : null;
}

/* ---------------- Panels ---------------- */

/**
 * Charging a student: the student shows a one-time pay code (QR), the vendor enters the
 * amount, and the student approves on their own phone with their wallet PIN. Money only
 * moves after the student approves, so the vendor never sees or types the student's PIN.
 */
function ChargePanel() {
  const qc = useQueryClient();
  const [payCode, setPayCode] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [charge, setCharge] = useState<VendorCharge | null>(null);
  const idemKey = useRef(newIdempotencyKey());

  // Poll until the student approves or declines, or the request expires.
  useEffect(() => {
    if (!charge || charge.status !== "PENDING") return;
    const t = setInterval(async () => {
      try {
        const c = await api<VendorCharge>(`/vendor-charges/${charge.id}`);
        if (c.status !== "PENDING") {
          setCharge(c);
          if (c.status === "APPROVED") {
            toast.success("Payment received");
            void qc.invalidateQueries({ queryKey: ["vendor-me"] });
            void qc.invalidateQueries({ queryKey: ["vendor-history"] });
          }
        }
      } catch {
        // keep polling
      }
    }, 2000);
    return () => clearInterval(t);
  }, [charge, qc]);

  const handleDecoded = (raw: string) => {
    const code = parsePayCode(raw);
    if (!code) {
      toast.error("That is not a StudentPay pay code");
      return;
    }
    setPayCode(code);
    toast.success("Pay code scanned");
  };

  const reset = () => {
    setCharge(null);
    setPayCode("");
    setAmount("");
    setNote("");
    idemKey.current = newIdempotencyKey();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = parsePayCode(payCode);
    const amt = Number(amount);
    if (!code) return toast.error("Pay code is 8 letters/numbers");
    if (!amt || amt <= 0) return toast.error("Enter a valid amount");
    setLoading(true);
    try {
      const c = await api<VendorCharge>("/vendor-charges", {
        method: "POST",
        body: {
          payCode: code,
          amount: toPesewas(amt),
          kind: "PURCHASE",
          ...(note.trim() ? { description: note.trim() } : {}),
        },
        idempotencyKey: idemKey.current,
      });
      setCharge(c);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Request failed");
      idemKey.current = newIdempotencyKey();
    } finally {
      setLoading(false);
    }
  };

  const cancel = async () => {
    if (!charge) return;
    try {
      setCharge(await api<VendorCharge>(`/vendor-charges/${charge.id}/cancel`, { method: "POST" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel");
    }
  };

  if (charge) {
    const amt = formatGhsFromPesewas(charge.amount);
    return (
      <Card title="Charge student" icon={<Banknote className="h-4 w-4 text-primary" />}>
        <div className="rounded-xl border border-border bg-background/50 p-4 space-y-1 text-sm">
          <Row k="Student" v={charge.studentFirstName ?? "—"} />
          <Row k="Amount" v={amt} strong />
          <Row k="Reference" v={charge.reference} />
          {charge.description ? <Row k="Note" v={charge.description} /> : null}
        </div>
        {charge.status === "PENDING" ? (
          <div className="mt-4 space-y-3 text-center">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
            <p className="text-sm">Waiting for the student to approve on their phone…</p>
            <p className="text-xs text-muted-foreground">
              Do not hand over goods until this shows Approved.
            </p>
            <button onClick={cancel} className="rounded-xl border border-border px-4 py-2 text-sm">
              <XCircle className="mr-1 inline h-4 w-4" /> Cancel request
            </button>
          </div>
        ) : charge.status === "APPROVED" ? (
          <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-primary" />
            <p className="mt-2 font-semibold">Approved</p>
            <p className="text-sm text-muted-foreground">{`${amt} was added to your balance.`}</p>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-center">
            <XCircle className="mx-auto h-8 w-8 text-destructive" />
            <p className="mt-2 font-semibold capitalize">{charge.status.toLowerCase()}</p>
            <p className="text-sm text-muted-foreground">
              {charge.declineReason ?? "No money moved. Do not hand anything over."}
            </p>
          </div>
        )}
        {charge.status !== "PENDING" && (
          <button
            onClick={reset}
            className="mt-4 w-full rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow"
          >
            New charge
          </button>
        )}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card
        title="Scan the student's pay code"
        icon={<ScanLine className="h-4 w-4 text-primary" />}
      >
        <QRScanner onDecoded={handleDecoded} />
      </Card>

      <Card title="Charge student" icon={<Banknote className="h-4 w-4 text-primary" />}>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground">
              Pay code (from the student's app)
            </label>
            <input
              value={payCode}
              onChange={(e) => setPayCode(e.target.value.toUpperCase())}
              placeholder="8 letters/numbers"
              maxLength={8}
              className="input-field mt-1 font-mono tracking-widest"
              required
            />
          </div>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (GHS)"
            className="input-field"
            required
            min="0.01"
            step="0.01"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What is it for? (optional)"
            maxLength={200}
            className="input-field"
          />
          <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p className="text-muted-foreground">
              The student approves on their own phone with their PIN. Never ask a student for their
              PIN.
            </p>
          </div>
          <button
            disabled={loading}
            className="w-full rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
          >
            {loading ? "Sending…" : "Send request to student"}
          </button>
        </form>
      </Card>
    </div>
  );
}

/**
 * Cash withdrawals are no longer done here with QR pay codes. They are done only on a registered
 * Student Pay POS device with the student's NFC card, PIN and the parent's confirmation.
 */
function PosWithdrawalsPanel() {
  return (
    <Card title="Cash withdrawals" icon={<ArrowUpFromLine className="h-4 w-4 text-primary" />}>
      <div className="space-y-3 text-sm">
        <p>
          Student cash withdrawals are now done only in the <strong>Student Pay POS</strong> app, on
          a device registered to your business. The student taps their Student Pay NFC card and
          enters their PIN, and the parent confirms.
        </p>
        <p className="text-muted-foreground">
          QR pay codes can no longer be used for cash withdrawals. You can still use them to charge
          students for goods in the Scan / Charge tab.
        </p>
        <p className="text-muted-foreground">
          To get a device registered, contact Student Pay. Withdrawals you process on the POS appear
          in your History and in your balance.
        </p>
      </div>
    </Card>
  );
}

function PayoutsPanel({ info }: { info?: VendorInfo }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(false);
  const idemKey = useRef(newIdempotencyKey());
  const list = useQuery({
    queryKey: ["vendor-payouts"],
    queryFn: () => api<Paged<Payout>>("/payouts?limit=50"),
    refetchInterval: 30_000,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!amt || amt <= 0) return toast.error("Enter a valid amount");
    setLoading(true);
    try {
      await api("/payouts", {
        method: "POST",
        body: { amount: toPesewas(amt) },
        idempotencyKey: idemKey.current,
      });
      toast.success("Payout requested. An admin will approve it.");
      setAmount("");
      idemKey.current = newIdempotencyKey();
      void qc.invalidateQueries({ queryKey: ["vendor-payouts"] });
      void qc.invalidateQueries({ queryKey: ["vendor-me"] });
    } catch (err) {
      const msg =
        err instanceof ApiError && err.code === "PAYOUT_DETAILS_MISSING"
          ? "No payout number is set. Ask StudentPay to add your MoMo number."
          : err instanceof Error
            ? err.message
            : "Payout failed";
      toast.error(msg);
      idemKey.current = newIdempotencyKey();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Payouts" icon={<Wallet className="h-4 w-4 text-primary" />}>
      <p className="mb-4 text-xs text-muted-foreground">
        Your balance is what StudentPay owes you for sales and cash withdrawals. Request a payout to
        your mobile money number. An admin approves every payout.
      </p>
      <div className="mb-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <p className="text-xs text-muted-foreground">Available balance</p>
        <p className="mt-1 text-3xl font-bold text-primary">
          {info ? formatGhsFromPesewas(info.balance) : "…"}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {info?.payout
            ? `Paid to ${PROVIDER_LABEL[info.payout.provider]} number ending ${info.payout.phoneLast4}`
            : "No payout number set yet. Ask StudentPay to add it."}
        </p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <input
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount (GHS)"
          className="input-field"
          required
          min="0.01"
          step="0.01"
        />
        <button
          disabled={loading || !info?.payout}
          className="w-full rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
        >
          {loading ? "Requesting…" : "Request payout"}
        </button>
      </form>
      <div className="mt-5 divide-y divide-border">
        {(list.data?.items ?? []).map((p) => (
          <div key={p.id} className="flex items-center justify-between py-3 text-sm">
            <div>
              <p className="font-medium">{formatGhsFromPesewas(p.amount)}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(p.createdAt).toLocaleString()}
                {p.failureReason ? ` · ${p.failureReason}` : ""}
              </p>
            </div>
            <span className="text-xs font-semibold capitalize">{p.status.toLowerCase()}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function HistoryPanel({ items, loading }: { items: LedgerItem[]; loading: boolean }) {
  return (
    <Card title="Transaction history" icon={<History className="h-4 w-4 text-primary" />}>
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {loading ? "Loading…" : "No transactions yet."}
        </p>
      ) : (
        <div className="divide-y divide-border">
          {items.map((t) => (
            <div key={t.id} className="flex items-center justify-between py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{LEDGER_LABEL[t.type]}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(t.createdAt).toLocaleString()}
                  {t.description ? ` · ${t.description}` : ""}
                </p>
              </div>
              <p className={`font-semibold ${t.amount > 0 ? "text-primary" : ""}`}>
                {t.amount > 0 ? "+" : "−"}
                {formatGhsFromPesewas(Math.abs(t.amount))}
              </p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function ProfilePanel({ info }: { info?: VendorInfo }) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    import("@/lib/guardian-auth").then(({ getSession }) => {
      const s = getSession();
      if (s) {
        setFullName(s.fullName || "");
        setPhone(s.phone || "");
      }
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await updateProfileFull({ fullName, phone });
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Vendor profile" icon={<UserIcon className="h-4 w-4 text-primary" />}>
      {info ? (
        <div className="mb-4 rounded-xl border border-border bg-background/50 p-4 space-y-1 text-sm">
          <Row k="Vendor ID" v={info.vendorId} />
          <Row k="Business" v={info.businessName} />
          <Row k="Location" v={info.location ?? "—"} />
          <Row k="Cash withdrawals" v={info.cashOutEnabled ? "Allowed" : "Not allowed"} />
        </div>
      ) : null}
      <p className="mb-3 text-xs text-muted-foreground">
        Business details and payout number are managed by StudentPay. Contact support to change
        them.
      </p>
      <form onSubmit={save} className="space-y-3">
        <div>
          <label className="text-xs text-muted-foreground">Your full name</label>
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="input-field mt-1"
            required
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Phone</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="input-field mt-1"
          />
        </div>
        <button
          disabled={loading}
          className="w-full rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
        >
          <Save className="mr-1 inline h-4 w-4" /> {loading ? "Saving…" : "Save profile"}
        </button>
      </form>
    </Card>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{k}</span>
      <span className={strong ? "font-bold" : "font-medium"}>{v}</span>
    </div>
  );
}
