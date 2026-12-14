import { useState } from "react";
import { Loader2, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { stepUp } from "@/lib/api";

export interface StepUpRequest {
  title: string;
  /** Show an authenticator code field (admins and anyone with 2FA on). */
  needTotp: boolean;
  /** Extra text field, e.g. a reason. Its value is passed to run(). */
  extraLabel?: string;
  run: (stepUpToken: string, extra: string) => Promise<void>;
}

/**
 * Asks the user to confirm it is them (password and, if needed, authenticator code)
 * before a sensitive action. The backend gives a one-time token for that action only.
 */
export function StepUpDialog({
  request,
  onClose,
}: {
  request: StepUpRequest | null;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  if (!request) return null;

  function close() {
    setPassword("");
    setTotp("");
    setExtra("");
    onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!request) return;
    setBusy(true);
    try {
      const token = await stepUp({
        password,
        totpCode: request.needTotp ? totp : undefined,
      });
      await request.run(token, extra);
      close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not confirm");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-card"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">{request.title}</h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Confirm it is you to continue.</p>
        {request.extraLabel ? (
          <>
            <label className="mt-4 block text-xs font-medium text-muted-foreground">
              {request.extraLabel}
            </label>
            <input
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              className="input-field mt-1"
              required
            />
          </>
        ) : null}
        <label className="mt-4 block text-xs font-medium text-muted-foreground">Password</label>
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="input-field mt-1"
          required
        />
        {request.needTotp ? (
          <>
            <label className="mt-4 block text-xs font-medium text-muted-foreground">
              Authenticator code
            </label>
            <input
              inputMode="numeric"
              maxLength={6}
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ""))}
              className="input-field mt-1 text-center font-mono tracking-[0.4em]"
              required
            />
          </>
        ) : null}
        <button
          disabled={busy}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ShieldCheck className="h-4 w-4" />
          )}
          Confirm
        </button>
      </form>
    </div>
  );
}
