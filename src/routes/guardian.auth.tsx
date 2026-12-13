import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Logo } from "@/components/Logo";
import { signIn, signUp } from "@/lib/guardian-auth";
import { ApiError } from "@/lib/api";
import { DASHBOARD_BY_ROLE, ROLE_LABEL, type Role } from "@/lib/roles";
import { Eye, EyeOff, Loader2, MailCheck, ShieldCheck, Store } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/guardian/auth")({
  head: () => ({
    meta: [
      { title: "Sign In — StudentPay" },
      { name: "description", content: "Sign in or create a StudentPay account." },
    ],
  }),
  component: GuardianAuth,
});

type SignupRole = "parent" | "student";

function GuardianAuth() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [loginAs, setLoginAs] = useState<"email" | "vendor">("email");
  const [role, setRole] = useState<SignupRole>("parent");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [needsTotp, setNeedsTotp] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [schoolCode, setSchoolCode] = useState("");

  function goToDashboard(r: Role | undefined, mustChangePassword?: boolean) {
    if (mustChangePassword) {
      navigate({ to: "/settings/change-password" });
      return;
    }
    navigate({ to: DASHBOARD_BY_ROLE[(r as Role) || "parent"] });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signin") {
        const s = await signIn(
          loginAs === "vendor" ? { vendorId } : { email },
          password,
          needsTotp ? totpCode : undefined,
        );
        toast.success("Welcome back");
        goToDashboard(s.role, s.mustChangePassword);
      } else {
        if (!fullName.trim()) throw new Error("Please enter your full name");
        if (role === "student" && !schoolCode.trim()) throw new Error("Enter your school code");
        await signUp({ fullName, email, phone, password, role, schoolCode });
        setSentTo(email.trim().toLowerCase());
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "TOTP_REQUIRED") {
        setNeedsTotp(true);
        toast.message("Enter the 6-digit code from your authenticator app");
      } else if (err instanceof ApiError && err.code === "VALIDATION_FAILED") {
        const first = (err.details as { message: string }[] | undefined)?.[0]?.message;
        toast.error(first ?? err.message);
      } else {
        toast.error(err instanceof Error ? err.message : "Something went wrong");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Logo />
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
          ← Back home
        </Link>
      </header>

      <main className="mx-auto grid max-w-5xl gap-10 px-6 pb-16 md:grid-cols-2 md:items-center">
        <section className="hidden md:block">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" /> Secure account
          </div>
          <h1 className="mt-4 font-display text-4xl font-bold leading-tight">
            Stay in control of every <span className="text-primary">GH₵</span> your student spends.
          </h1>
          <p className="mt-4 text-muted-foreground">
            Send, receive, spend, and track your money with ease. Student Pay connects students,
            parents, and schools through secure digital payments.
          </p>
        </section>

        <section className="rounded-2xl border border-border bg-card p-6 shadow-card">
          {sentTo ? (
            <div className="space-y-3 text-center">
              <MailCheck className="mx-auto h-10 w-10 text-primary" />
              <h2 className="font-display text-xl font-semibold">Check your email</h2>
              <p className="text-sm text-muted-foreground">
                If <span className="font-medium text-foreground">{sentTo}</span> can be used, we
                sent a link to verify it. Open it, then sign in.
              </p>
              {role === "student" && (
                <p className="text-xs text-muted-foreground">
                  Your school also has to approve your account before you can use money features.
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setSentTo(null);
                  setMode("signin");
                }}
                className="mt-2 w-full rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow"
              >
                Go to sign in
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 rounded-full border border-border bg-background/40 p-1">
                {(["signin", "signup"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMode(m);
                      setNeedsTotp(false);
                    }}
                    className={`flex-1 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                      mode === m
                        ? "bg-gradient-primary text-primary-foreground shadow-glow"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {m === "signin" ? "Sign in" : "Create account"}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {mode === "signin" && (
                  <div className="grid grid-cols-2 gap-2">
                    {(["email", "vendor"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setLoginAs(v)}
                        className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                          loginAs === v
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {v === "email" ? "Student / Parent / Admin" : "Vendor"}
                      </button>
                    ))}
                  </div>
                )}

                {mode === "signup" && (
                  <>
                    <div>
                      <span className="text-xs font-medium text-muted-foreground">I am a…</span>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        {(["parent", "student"] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRole(r)}
                            className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                              role === r
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-background/40 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {ROLE_LABEL[r]}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted-foreground">
                        <Store className="mt-0.5 h-3 w-3 shrink-0" />
                        Vendors can't sign up here. Studentpay creates vendor accounts and gives you
                        a vendor ID.
                      </p>
                    </div>
                    <Field label="Full name">
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Akosua Mensah"
                        className="input-field"
                        required
                        minLength={2}
                      />
                    </Field>
                    <Field label="Phone number (optional)">
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0245558821"
                        className="input-field"
                      />
                    </Field>
                    {role === "student" && (
                      <Field label="School code">
                        <input
                          value={schoolCode}
                          onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                          placeholder="Given by your school, e.g. UG-LEGON"
                          className="input-field font-mono tracking-widest"
                          required
                        />
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Your school approves new students before money features turn on.
                        </p>
                      </Field>
                    )}
                    {role === "parent" && (
                      <p className="rounded-xl border border-border bg-background/40 p-3 text-[11px] text-muted-foreground">
                        After signing in, link your child with the 8-character code they create in
                        their StudentPay app (Profile → Link a parent).
                      </p>
                    )}
                  </>
                )}

                {mode === "signin" && loginAs === "vendor" ? (
                  <Field label="Vendor ID">
                    <input
                      value={vendorId}
                      onChange={(e) => setVendorId(e.target.value.toUpperCase())}
                      placeholder="VND-XXXXXX"
                      className="input-field font-mono tracking-widest"
                      required
                      pattern="VND-[A-Z0-9]{6}"
                      title="Your vendor ID looks like VND-ABC123"
                    />
                  </Field>
                ) : (
                  <Field label="Email">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@email.com"
                      className="input-field"
                      required
                    />
                  </Field>
                )}

                <Field label="Password">
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === "signup" ? "At least 12 characters" : "Your password"}
                      className="input-field pr-10"
                      required
                      minLength={mode === "signup" ? 12 : 1}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-2 flex items-center px-1 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>

                {mode === "signin" && needsTotp && (
                  <Field label="2FA code">
                    <input
                      inputMode="numeric"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="123456"
                      className="input-field font-mono tracking-widest"
                      required
                      autoFocus
                    />
                  </Field>
                )}

                {mode === "signin" && loginAs === "email" && (
                  <div className="text-right">
                    <Link
                      to="/guardian/forgot-password"
                      className="text-xs text-primary hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                )}
                {mode === "signin" && loginAs === "vendor" && (
                  <p className="text-[11px] text-muted-foreground">
                    Forgot your vendor password? Ask Studentpay support to reset it.
                  </p>
                )}

                <button
                  disabled={loading}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow transition hover:scale-[1.01] disabled:opacity-60"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {mode === "signin" ? "Sign in" : "Create account"}
                </button>
              </form>

              <p className="mt-4 text-center text-xs text-muted-foreground">
                {mode === "signin" ? "New here?" : "Already have an account?"}{" "}
                <button
                  type="button"
                  onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
                  className="text-primary hover:underline"
                >
                  {mode === "signin" ? "Create one" : "Sign in"}
                </button>
              </p>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
