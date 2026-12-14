import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { Logo } from "@/components/Logo";
import { QuickActions } from "@/components/QuickActions";
import { BottomNav } from "@/components/BottomNav";
import { formatGHS, type Transaction, type TxCategory } from "@/lib/mock-store";
import { useWalletView } from "@/lib/wallet-data";
import { useGuardian } from "@/hooks/use-guardian";

import { signOut } from "@/lib/guardian-auth";
import { generateAIAlerts, type AlertLevel } from "@/lib/ai-alerts";
import {
  ArrowDownLeft,
  ArrowUpRight,
  LogOut,
  Sparkles,
  CreditCard,
  Wallet,
  Send,
  Store,
  ShieldCheck,
} from "lucide-react";

export const Route = createFileRoute("/parent")({
  head: () => ({
    meta: [
      { title: "Parent Dashboard — StudentPay" },
      { name: "description", content: "Top up your student and get AI-powered alerts." },
    ],
  }),
  component: ParentDashboard,
});

function ParentDashboard() {
  const navigate = useNavigate();
  const guardian = useGuardian();
  const { student, setSelected, account, transactions } = useWalletView(guardian);

  useEffect(() => {
    if (!guardian) {
      navigate({ to: "/guardian/auth" });
      return;
    }
    const role = (guardian.role as "parent" | "student" | "vendor" | "admin") || "parent";
    if (role !== "parent") {
      const map = { student: "/student", vendor: "/vendor", admin: "/admin" } as const;
      navigate({ to: map[role as "student" | "vendor" | "admin"] });
    }
  }, [guardian, navigate]);

  const aiAlerts = useMemo(
    () => (student ? generateAIAlerts(account, transactions) : []),
    [account, transactions, student],
  );

  if (!guardian) return null;

  const recent = transactions.slice(0, 5);

  return (
    <div className="relative min-h-screen overflow-hidden pb-24">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-32 -left-32 h-96 w-96 rounded-full bg-gradient-primary opacity-20 blur-3xl" />
        <div className="absolute top-1/3 -right-32 h-96 w-96 rounded-full bg-primary/20 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-accent/20 blur-3xl" />
      </div>

      <header className="mx-auto grid w-full max-w-md grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:max-w-lg sm:px-5 sm:py-5 lg:max-w-2xl">
        <Logo />
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/guardian/profile"
            className="group flex min-w-0 items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1.5"
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-primary text-[11px] font-bold text-primary-foreground">
              {guardian.fullName.trim().charAt(0).toUpperCase()}
            </span>
            <span className="hidden max-w-[9rem] truncate text-xs font-medium text-foreground group-hover:text-primary sm:block">
              {guardian.fullName.split(" ")[0]}
            </span>
          </Link>
          <button
            onClick={() => {
              signOut();
              navigate({ to: "/" });
            }}
            aria-label="Sign out"
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 py-2 text-xs text-muted-foreground hover:border-primary hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-4 sm:max-w-lg sm:px-5 lg:max-w-2xl">
        <p className="mb-3 text-sm text-muted-foreground">
          Welcome back,{" "}
          <span className="font-semibold text-foreground">{guardian.fullName.split(" ")[0]}</span>
        </p>

        {/* Balance card */}
        <section className="rounded-3xl bg-gradient-primary p-5 text-primary-foreground shadow-glow sm:p-6">
          <div className="text-xs opacity-80">Wallet balance</div>
          <div className="mt-1 font-display text-[clamp(1.75rem,8vw,2.5rem)] font-bold leading-tight">
            {formatGHS(account.balance)}
          </div>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 text-xs">
            <div className="min-w-0">
              <div className="opacity-70">Student</div>
              <div className="truncate font-semibold">{account.studentName}</div>
            </div>
            <div className="text-right">
              <div className="opacity-70">ID</div>
              <div className="font-mono tracking-wider">
                {account.studentId ? account.studentId.slice(0, 8).toUpperCase() : "—"}
              </div>
            </div>
          </div>
          {guardian.students.length > 1 && (
            <select
              aria-label="Choose child"
              className="mt-4 w-full rounded-xl bg-white/15 px-3 py-2 text-sm text-primary-foreground"
              value={student?.studentId ?? ""}
              onChange={(e) => setSelected(e.target.value)}
            >
              {guardian.students.map((k) => (
                <option key={k.studentId} value={k.studentId} className="text-foreground">
                  {k.name ?? k.studentId}
                </option>
              ))}
            </select>
          )}
          {!student && (
            <Link
              to="/settings/school"
              className="mt-4 inline-block rounded-xl bg-white/20 px-3 py-2 text-xs font-semibold"
            >
              Link your child with their link code
            </Link>
          )}
        </section>

        {student && (
          <Link
            to="/parent/withdrawals"
            className="mt-4 flex items-center gap-3 rounded-2xl border border-primary/30 bg-card p-4 hover:border-primary"
          >
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">Withdrawals & controls</div>
              <div className="truncate text-xs text-muted-foreground">
                Cash withdrawals and reasons, limits, freeze, reports
              </div>
            </div>
            <span className="text-primary">→</span>
          </Link>
        )}

        {/* Quick actions */}
        <section className="mt-5">
          <QuickActions />
        </section>

        {/* AI Alerts */}
        <section className="mt-6 rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 to-transparent p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">
              AI Alerts
            </h2>
            <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
              LIVE
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {aiAlerts.slice(0, 2).map((a) => (
              <AlertCard
                key={a.id}
                level={a.level}
                title={a.title}
                emoji={a.emoji}
                message={a.message}
              />
            ))}
          </div>
          <Link
            to="/insights"
            className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
          >
            See all insights →
          </Link>
        </section>

        {/* Recent Transactions */}
        <section className="mt-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xs uppercase tracking-wider text-muted-foreground">
              Recent transactions
            </h2>
            <Link to="/transactions" className="text-xs font-medium text-primary hover:underline">
              See all
            </Link>
          </div>
          <div className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
            {recent.length === 0 && (
              <div className="p-5 text-center text-sm text-muted-foreground">
                No transactions yet
              </div>
            )}
            {recent.map((t) => (
              <CategoryTxRow key={t.id} tx={t} />
            ))}
          </div>
        </section>
      </main>

      <BottomNav />
    </div>
  );
}

function AlertCard({
  level,
  title,
  emoji,
  message,
}: {
  level: AlertLevel;
  title: string;
  emoji: string;
  message: string;
}) {
  const styles: Record<AlertLevel, string> = {
    info: "border-border bg-card",
    success: "border-primary/40 bg-primary/5",
    warning: "border-warning/40 bg-warning/5",
    critical: "border-destructive/50 bg-destructive/10",
  };
  return (
    <div className={`rounded-xl border p-3 ${styles[level]}`}>
      <div className="text-sm font-semibold">
        <span className="mr-1.5">{emoji}</span>
        {title}
      </div>
      <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{message}</div>
    </div>
  );
}

function categoryIcon(c: TxCategory) {
  switch (c) {
    case "POS Withdrawal":
      return CreditCard;
    case "Wallet Funding":
      return Wallet;
    case "Transfer":
      return Send;
    case "Vendor Payment":
      return Store;
  }
}

function CategoryTxRow({ tx }: { tx: Transaction }) {
  const isDeposit = tx.type === "deposit";
  const category: TxCategory = tx.category ?? (isDeposit ? "Wallet Funding" : "Vendor Payment");
  const Icon = categoryIcon(category);
  return (
    <div className="flex items-center gap-3 p-3.5 sm:p-4">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
          isDeposit ? "bg-primary/15 text-primary" : "bg-warning/15 text-warning"
        }`}
      >
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{category}</div>
        <div className="truncate text-[11px] text-muted-foreground sm:text-xs">
          {tx.note ?? tx.method ?? "—"} · {timeAgo(tx.createdAt)}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {isDeposit ? (
          <ArrowDownLeft className="h-3.5 w-3.5 text-primary" />
        ) : (
          <ArrowUpRight className="h-3.5 w-3.5 text-warning" />
        )}
        <span
          className={`font-mono text-[13px] font-semibold sm:text-sm ${
            isDeposit ? "text-primary" : "text-foreground"
          }`}
        >
          {isDeposit ? "+" : "−"} {formatGHS(tx.amount)}
        </span>
      </div>
    </div>
  );
}

function timeAgo(ts: number) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
