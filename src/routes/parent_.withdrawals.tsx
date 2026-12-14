import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CreditCard,
  Flag,
  Loader2,
  Lock,
  LockOpen,
  Phone,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { StepUpDialog, type StepUpRequest } from "@/components/StepUpDialog";
import { useRequireRole } from "@/lib/roles";
import {
  api,
  formatGhsFromPesewas,
  toPesewas,
  type AppNotification,
  type ChildWithdrawal,
  type Me,
  type Paged,
  type WithdrawalControls,
} from "@/lib/api";

export const Route = createFileRoute("/parent_/withdrawals")({
  head: () => ({
    meta: [
      { title: "Withdrawals & controls — StudentPay" },
      {
        name: "description",
        content:
          "See your child's cash withdrawals and reasons, set withdrawal limits, freeze the account and report anything suspicious.",
      },
    ],
  }),
  component: ParentWithdrawals,
});

function errMsg(err: unknown, fallback = "Something went wrong") {
  return err instanceof Error ? err.message : fallback;
}

function ParentWithdrawals() {
  const user = useRequireRole("parent");
  const children = useMemo(() => user?.students ?? [], [user]);
  const [studentId, setStudentId] = useState<string>("");
  const [stepUpReq, setStepUpReq] = useState<StepUpRequest | null>(null);

  useEffect(() => {
    if (!studentId && children[0]) setStudentId(children[0].studentId);
  }, [children, studentId]);

  const me = useQuery({
    queryKey: ["me"],
    enabled: !!user,
    queryFn: () => api<Me>("/users/me"),
  });

  if (!user) return null;
  const child = children.find((c) => c.studentId === studentId);

  return (
    <div className="min-h-screen pb-16">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-4 sm:px-5 sm:py-5">
        <Logo />
        <Link
          to="/parent"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Dashboard
        </Link>
      </header>

      <main className="mx-auto w-full max-w-2xl space-y-5 px-4 sm:px-5">
        <div>
          <h1 className="text-xl font-semibold">Withdrawals & controls</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cash withdrawals happen only at a Student Pay POS with your child's NFC card and PIN.
            You confirm with the SMS code we send you.
          </p>
        </div>

        {children.length === 0 ? (
          <section className="rounded-2xl border border-border bg-card p-5 text-sm">
            Link your child first.{" "}
            <Link to="/settings/school" className="text-primary">
              Link with their code
            </Link>
          </section>
        ) : children.length > 1 ? (
          <select
            aria-label="Choose child"
            className="input-field"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
          >
            {children.map((c) => (
              <option key={c.studentId} value={c.studentId}>
                {c.name ?? c.studentId}
              </option>
            ))}
          </select>
        ) : null}

        {me.data ? <PhoneCard me={me.data} onVerified={() => void me.refetch()} /> : null}

        {studentId ? (
          <>
            <ControlsCard
              studentId={studentId}
              childName={child?.name ?? "your child"}
              needTotp={!!me.data?.twoFactorEnabled}
              askStepUp={setStepUpReq}
            />
            <WithdrawalsCard studentId={studentId} />
          </>
        ) : null}

        <NotificationsCard />
      </main>

      <StepUpDialog request={stepUpReq} onClose={() => setStepUpReq(null)} />
    </div>
  );
}

function Card({
  title,
  icon,
  children,
  tone,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  tone?: "danger";
}) {
  return (
    <section
      className={`rounded-2xl border bg-card p-4 shadow-card sm:p-5 ${
        tone === "danger" ? "border-destructive/50" : "border-border"
      }`}
    >
      <div className="mb-3 flex items-center gap-2">
        {icon}
        <h2 className="font-semibold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

/* ---------------- phone verification (SMS codes and alerts go here) ---------------- */

function PhoneCard({ me, onVerified }: { me: Me; onVerified: () => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  if (me.phoneVerified) return null;

  async function send() {
    setBusy(true);
    try {
      await api("/users/me/phone/send-code", { method: "POST" });
      setSent(true);
      toast.success("We sent a code by SMS");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/users/me/phone/verify", { method: "POST", body: { code } });
      toast.success("Phone number confirmed");
      onVerified();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Confirm your phone number" icon={<Phone className="h-4 w-4 text-primary" />}>
      {!me.phone ? (
        <p className="text-sm text-muted-foreground">
          Add your phone number in your{" "}
          <Link to="/guardian/profile" className="text-primary">
            profile
          </Link>{" "}
          first. Your child gives this number at the POS, and we send you the SMS code to approve
          each withdrawal.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Confirm {me.phone} to get SMS alerts for every withdrawal. Your child gives this number
            at the POS, and we send you a code to approve each withdrawal.
          </p>
          {!sent ? (
            <button
              onClick={send}
              disabled={busy}
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-gradient-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Send code
            </button>
          ) : (
            <form onSubmit={verify} className="mt-3 flex gap-2">
              <input
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="6-digit code"
                className="input-field text-center font-mono tracking-[0.4em]"
              />
              <button
                disabled={busy || code.length !== 6}
                className="rounded-xl bg-gradient-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                Confirm
              </button>
            </form>
          )}
        </>
      )}
    </Card>
  );
}

/* ---------------- limits and freeze ---------------- */

const ghsInput = (pesewas: number | null) => (pesewas === null ? "" : String(pesewas / 100));

function ControlsCard({
  studentId,
  childName,
  needTotp,
  askStepUp,
}: {
  studentId: string;
  childName: string;
  needTotp: boolean;
  askStepUp: (r: StepUpRequest) => void;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["withdrawal-controls", studentId],
    queryFn: () => api<WithdrawalControls>(`/guardians/children/${studentId}/controls`),
  });
  const [daily, setDaily] = useState("");
  const [perTx, setPerTx] = useState("");
  const [alwaysOtp, setAlwaysOtp] = useState(false);
  const [freezeReason, setFreezeReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    setDaily(ghsInput(q.data.mine.dailyLimit));
    setPerTx(ghsInput(q.data.mine.perWithdrawalLimit));
    setAlwaysOtp(q.data.mine.alwaysRequireOtp);
  }, [q.data]);

  const reload = () => {
    void qc.invalidateQueries({ queryKey: ["withdrawal-controls", studentId] });
    void qc.invalidateQueries({ queryKey: ["child-withdrawals", studentId] });
  };

  if (q.isLoading || !q.data) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const c = q.data;

  function parseLimit(v: string): number | null | undefined {
    if (!v.trim()) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return toPesewas(n);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const dailyLimit = parseLimit(daily);
    const perWithdrawalLimit = parseLimit(perTx);
    if (dailyLimit === undefined || perWithdrawalLimit === undefined) {
      return toast.error("Enter amounts above GHS 0, or leave empty for no limit of your own");
    }
    setBusy(true);
    try {
      await api(`/guardians/children/${studentId}/controls`, {
        method: "PUT",
        body: { dailyLimit, perWithdrawalLimit, alwaysRequireOtp: alwaysOtp },
      });
      toast.success("Limits saved");
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  async function freeze() {
    setBusy(true);
    try {
      await api(`/guardians/children/${studentId}/freeze`, {
        method: "POST",
        body: freezeReason.trim() ? { reason: freezeReason.trim() } : {},
      });
      setFreezeReason("");
      toast.success("Account frozen. No payments or withdrawals are possible.");
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  const otpText =
    c.system.otpMode === "ALWAYS"
      ? "Every withdrawal needs your SMS code."
      : c.effective.alwaysRequireOtp
        ? "Every withdrawal needs your SMS code (you asked for this)."
        : `Withdrawals above ${formatGhsFromPesewas(c.system.otpThreshold)} need your SMS code.`;

  return (
    <>
      <Card
        title={c.frozen ? "Account frozen" : "Freeze account"}
        icon={
          c.frozen ? (
            <Lock className="h-4 w-4 text-destructive" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-primary" />
          )
        }
        tone={c.frozen ? "danger" : undefined}
      >
        {c.frozen ? (
          <>
            <p className="text-sm">
              {childName}'s account has been frozen since{" "}
              {new Date(c.frozen.since).toLocaleString()}. No payments, transfers or cash
              withdrawals are possible.
              {c.frozen.reason ? ` Reason: ${c.frozen.reason}` : ""}
            </p>
            <button
              onClick={() =>
                askStepUp({
                  title: "Unfreeze account",
                  needTotp,
                  run: async (token) => {
                    await api(`/guardians/children/${studentId}/unfreeze`, {
                      method: "POST",
                      stepUpToken: token,
                    });
                    toast.success("Account unfrozen");
                    reload();
                  },
                })
              }
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-primary/40 px-4 py-2 text-sm text-primary hover:bg-primary/10"
            >
              <LockOpen className="h-4 w-4" /> Unfreeze
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Freezing stops all payments and cash withdrawals at once, for example if the card is
              lost. You can unfreeze at any time with your password.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                value={freezeReason}
                onChange={(e) => setFreezeReason(e.target.value.replace(/[<>]/g, ""))}
                maxLength={300}
                placeholder="Reason (optional)"
                className="input-field"
              />
              <button
                onClick={freeze}
                disabled={busy}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-destructive/50 px-4 py-2.5 text-sm font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-60"
              >
                <Lock className="h-4 w-4" /> Freeze now
              </button>
            </div>
          </>
        )}
      </Card>

      <Card title="Withdrawal limits" icon={<SlidersHorizontal className="h-4 w-4 text-primary" />}>
        <form onSubmit={save} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">
                Daily limit (GHS)
              </span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={daily}
                onChange={(e) => setDaily(e.target.value)}
                placeholder="No limit of my own"
                className="input-field"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">
                Limit per withdrawal (GHS)
              </span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={perTx}
                onChange={(e) => setPerTx(e.target.value)}
                placeholder="No limit of my own"
                className="input-field"
              />
            </label>
          </div>
          {c.system.otpMode !== "ALWAYS" && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={alwaysOtp}
                onChange={(e) => setAlwaysOtp(e.target.checked)}
              />
              Always send me an SMS code to approve, whatever the amount
            </label>
          )}
          <div className="rounded-xl border border-border bg-background/40 p-3 text-xs text-muted-foreground">
            <p>
              Limits that apply now:{" "}
              <strong className="text-foreground">
                {formatGhsFromPesewas(
                  Math.min(c.effective.perWithdrawalLimit ?? Infinity, c.system.maxPerWithdrawal),
                )}
              </strong>{" "}
              per withdrawal,{" "}
              <strong className="text-foreground">
                {formatGhsFromPesewas(
                  Math.min(c.effective.dailyLimit ?? Infinity, c.system.maxPerDay),
                )}
              </strong>{" "}
              per day. {otpText}
            </p>
            <p className="mt-1">
              If another parent set a lower limit, the lower one applies. Student Pay's own maximum
              is {formatGhsFromPesewas(c.system.maxPerWithdrawal)} per withdrawal and{" "}
              {formatGhsFromPesewas(c.system.maxPerDay)} per day.
            </p>
          </div>
          <button
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save limits
          </button>
        </form>
      </Card>
    </>
  );
}

/* ---------------- withdrawals, reasons and reports ---------------- */

function WithdrawalsCard({ studentId }: { studentId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["child-withdrawals", studentId],
    queryFn: () =>
      api<Paged<ChildWithdrawal>>(`/guardians/children/${studentId}/withdrawals?limit=50`),
    refetchInterval: 60_000,
  });
  const [reporting, setReporting] = useState<ChildWithdrawal | null>(null);
  const items = q.data?.items ?? [];

  return (
    <Card title="Cash withdrawals" icon={<CreditCard className="h-4 w-4 text-primary" />}>
      {reporting ? (
        <ReportForm
          studentId={studentId}
          withdrawal={reporting}
          onDone={() => {
            setReporting(null);
            void qc.invalidateQueries({ queryKey: ["child-withdrawals", studentId] });
            void qc.invalidateQueries({ queryKey: ["withdrawal-controls", studentId] });
          }}
        />
      ) : null}
      <div className="divide-y divide-border">
        {items.map((w) => (
          <div key={w.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {formatGhsFromPesewas(w.amount)} · {w.reasonLabel ?? "No reason given"}
                {w.status === "REVERSED" ? " · Reversed" : ""}
              </p>
              {w.reasonNote ? (
                <p className="text-xs text-muted-foreground">"{w.reasonNote}"</p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {w.vendorBusinessName ?? "Vendor"}
                {w.deviceName ? ` · ${w.deviceName}` : ""} ·{" "}
                {w.channel === "POS_NFC" ? "NFC card" : "Pay code (old)"} ·{" "}
                {new Date(w.createdAt).toLocaleString()} · {w.reference}
              </p>
            </div>
            {w.reported ? (
              <span className="rounded-full bg-warning/15 px-3 py-1 text-xs text-warning">
                Reported
              </span>
            ) : w.transactionId ? (
              <button
                onClick={() => setReporting(w)}
                className="inline-flex items-center gap-1 rounded-full border border-destructive/40 px-3 py-1 text-xs text-destructive hover:bg-destructive/10"
              >
                <Flag className="h-3 w-3" /> Report
              </button>
            ) : null}
          </div>
        ))}
        {items.length === 0 && !q.isLoading && (
          <p className="py-6 text-center text-sm text-muted-foreground">No withdrawals yet.</p>
        )}
        {q.isLoading && <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>}
      </div>
    </Card>
  );
}

function ReportForm({
  studentId,
  withdrawal,
  onDone,
}: {
  studentId: string;
  withdrawal: ChildWithdrawal;
  onDone: () => void;
}) {
  const [description, setDescription] = useState("");
  const [freeze, setFreeze] = useState(true);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/guardians/children/${studentId}/reports`, {
        method: "POST",
        body: { transactionId: withdrawal.transactionId, description: description.trim(), freeze },
      });
      toast.success(
        freeze
          ? "Reported and account frozen. Student Pay will look into it."
          : "Reported. Student Pay will look into it.",
      );
      onDone();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mb-4 space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4"
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="h-4 w-4 text-destructive" />
        Report {formatGhsFromPesewas(withdrawal.amount)} at{" "}
        {withdrawal.vendorBusinessName ?? "vendor"}
      </div>
      <textarea
        required
        minLength={1}
        maxLength={1000}
        value={description}
        onChange={(e) => setDescription(e.target.value.replace(/[<>]/g, ""))}
        placeholder="What looks wrong? For example: my child says they did not make this withdrawal."
        className="input-field min-h-24"
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={freeze} onChange={(e) => setFreeze(e.target.checked)} />
        Also freeze the account now
      </label>
      <div className="flex gap-2">
        <button
          disabled={busy || !description.trim()}
          className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground disabled:opacity-60"
        >
          Send report
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-xl border border-border px-4 py-2 text-sm"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ---------------- notifications ---------------- */

function NotificationsCard() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api<Paged<AppNotification> & { unreadCount: number }>("/notifications?limit=20"),
    refetchInterval: 60_000,
  });
  const items = q.data?.items ?? [];
  const unread = q.data?.unreadCount ?? 0;

  async function readAll() {
    try {
      await api("/notifications/read-all", { method: "POST" });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  return (
    <Card
      title={unread ? `Notifications (${unread} new)` : "Notifications"}
      icon={<Bell className="h-4 w-4 text-primary" />}
    >
      {unread > 0 && (
        <button onClick={readAll} className="mb-2 text-xs text-primary">
          Mark all as read
        </button>
      )}
      <div className="divide-y divide-border">
        {items.map((n) => (
          <div key={n.id} className="py-3">
            <p className={`text-sm ${n.read ? "" : "font-semibold"}`}>
              {n.read ? null : (
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-primary" />
              )}
              {n.title}
            </p>
            <p className="text-xs text-muted-foreground">{n.body}</p>
            <p className="text-[11px] text-muted-foreground">
              {new Date(n.createdAt).toLocaleString()}
            </p>
          </div>
        ))}
        {items.length === 0 && !q.isLoading && (
          <p className="py-6 text-center text-sm text-muted-foreground">No notifications yet.</p>
        )}
      </div>
    </Card>
  );
}
