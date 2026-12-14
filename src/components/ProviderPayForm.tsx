import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { type PaymentMethod } from "@/lib/mock-store";
import { useGuardian } from "@/hooks/use-guardian";
import { api, ApiError, newIdempotencyKey, toPesewas, type TopUp } from "@/lib/api";
import { useSelectedStudent } from "@/lib/wallet-data";

export interface ProviderConfig {
  method: PaymentMethod;
  name: string;
  short: string;
  bg: string;
  fg: string;
  numberLabel: string;
  numberPlaceholder: string;
  paystackProvider: "mtn" | "vod" | "atl";
}

export function ProviderPayForm({
  config,
  initialAmount,
}: {
  config: ProviderConfig;
  initialAmount?: string;
}) {
  const navigate = useNavigate();
  const guardian = useGuardian();
  const { student } = useSelectedStudent(guardian);
  const [amount, setAmount] = useState(initialAmount ?? "");
  const [loading, setLoading] = useState(false);
  // One key per attempt, so a double tap cannot start two payments.
  const [idemKey] = useState(() => newIdempotencyKey());

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return toast.error("Enter a valid amount");
    if (!guardian) return toast.error("Please sign in first");
    if (!student) return toast.error("Link a student wallet first");
    setLoading(true);
    try {
      // The backend starts the Paystack payment; only it holds the secret key.
      const topup = await api<TopUp>("/topups", {
        method: "POST",
        body: { studentId: student.studentId, amount: toPesewas(amt) },
        idempotencyKey: idemKey,
      });
      if (!topup.authorizationUrl) throw new Error("Payment could not be started");
      window.location.href = topup.authorizationUrl;
    } catch (err) {
      const msg =
        err instanceof ApiError && err.code === "STUDENT_NOT_APPROVED"
          ? "This student is waiting for school approval"
          : err instanceof Error
            ? err.message
            : "Payment failed";
      toast.error(msg);
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md sm:max-w-lg lg:max-w-2xl px-4 sm:px-5 pb-32 pt-6">
      <button
        type="button"
        onClick={() => navigate({ to: "/add-money" })}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div
        className="flex items-center gap-3 rounded-2xl p-5"
        style={{ background: config.bg, color: config.fg }}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-black/15 font-bold">
          {config.short}
        </div>
        <div>
          <h1 className="text-lg font-semibold leading-tight">{config.name}</h1>
          <div className="text-xs opacity-80">Mobile Money</div>
        </div>
      </div>

      <form
        onSubmit={handlePay}
        className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-card"
      >
        <label className="block text-xs font-medium text-muted-foreground">Amount (GH₵)</label>
        <div className="relative mt-1">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">
            GH₵
          </span>
          <input
            type="number"
            min="1"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="w-full rounded-xl border border-border bg-input py-3 pl-14 pr-4 text-lg font-semibold outline-none focus:border-primary"
          />
        </div>

        <p className="mt-5 rounded-xl bg-background/60 p-3 text-xs leading-relaxed text-muted-foreground">
          You will finish on the secure Paystack page. Enter your {config.short} number there and
          approve the prompt on your phone with your MoMo PIN.
        </p>

        <button
          disabled={loading}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 font-semibold shadow-glow transition hover:scale-[1.01] disabled:opacity-60"
          style={{ background: config.bg, color: config.fg }}
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Waiting for prompt…
            </>
          ) : (
            <>Pay Now</>
          )}
        </button>

        <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          Secure payments powered by Student Pay
        </div>
      </form>
    </div>
  );
}
