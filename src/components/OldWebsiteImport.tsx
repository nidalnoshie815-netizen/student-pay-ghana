import { useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, ClipboardCopy, Loader2, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import type { StepUpRequest } from "@/components/StepUpDialog";

/**
 * Super admin tool: copy people who signed up on the old website (Lovable Cloud) into the
 * Studentpay backend. Step 1 gets the list from Lovable, step 2 checks it (nothing is saved),
 * step 3 moves them. Balances are not copied: they were never real money.
 */

// Read-only query. Robert pastes this into the Lovable chat, which runs it on the old database.
export const OLD_USERS_QUERY = `select coalesce(json_agg(t order by t.created_at), '[]'::json) as users
from (
  select
    u.email,
    coalesce(p.full_name, u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name') as full_name,
    coalesce(p.phone, u.raw_user_meta_data->>'phone') as phone,
    (select string_agg(r.role::text, ',') from public.user_roles r where r.user_id = u.id) as roles,
    p.school,
    p.business_name,
    coalesce(p.suspended, false) as suspended,
    case when jsonb_typeof(p.students) = 'array' then p.students else '[]'::jsonb end as students,
    u.created_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.email is not null and u.deleted_at is null
) t;`;

const LOVABLE_PROMPT = `Please run this READ-ONLY SQL query on my Lovable Cloud database. Do not change any data, tables or code. Show me the full result of the "users" column as plain JSON text in a code block so I can copy it.

${OLD_USERS_QUERY}`;

type Action = "PARENT" | "STUDENT" | "VENDOR" | "SKIP";

interface ImportRow {
  email: string;
  fullName: string;
  oldRole: string;
  action: Action;
  note?: string;
  schoolCode?: string;
  vendorId?: string;
  temporaryPassword?: string;
}

interface ImportResult {
  dryRun: boolean;
  emailsWillBeSent: boolean;
  summary: { parents: number; students: number; vendors: number; skipped: number };
  unmatchedSchools: string[];
  schools: { code: string; name: string }[];
  rows: ImportRow[];
}

const ACTION_LABEL: Record<Action, string> = {
  PARENT: "Parent",
  STUDENT: "Student",
  VENDOR: "Vendor",
  SKIP: "Not moved",
};

/** Accepts the JSON array, {users:[...]}, or Lovable's one-row result [{users:[...]}]. */
function parseList(text: string): unknown[] {
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf("]"), text.lastIndexOf("}"));
  if (start < 0 || end < start) throw new Error("Paste the list you got from Lovable first");
  let data: unknown = JSON.parse(text.slice(start, end + 1));
  if (
    Array.isArray(data) &&
    data.length === 1 &&
    Array.isArray((data[0] as { users?: unknown })?.users)
  ) {
    data = (data[0] as { users: unknown[] }).users;
  }
  if (!Array.isArray(data) && Array.isArray((data as { users?: unknown })?.users)) {
    data = (data as { users: unknown[] }).users;
  }
  if (!Array.isArray(data) || data.length === 0) throw new Error("The list is empty");
  return data;
}

export function OldWebsiteImport({ askStepUp }: { askStepUp: (r: StepUpRequest) => void }) {
  const [text, setText] = useState("");
  const [includeVendors, setIncludeVendors] = useState(false);
  const [sendInvites, setSendInvites] = useState(true);
  const [schoolCodes, setSchoolCodes] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const body = (users: unknown[], dryRun: boolean) => ({
    users,
    dryRun,
    includeVendors,
    sendInvites,
    schoolCodes: Object.fromEntries(Object.entries(schoolCodes).filter(([, v]) => v)),
  });

  async function check() {
    setBusy(true);
    setDone(null);
    try {
      const users = parseList(text);
      setPreview(
        await api<ImportResult>("/admin/legacy-import", {
          method: "POST",
          body: body(users, true),
        }),
      );
    } catch (err) {
      toast.error(
        err instanceof SyntaxError
          ? "That text is not the list from Lovable"
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }

  function moveNow() {
    let users: unknown[];
    try {
      users = parseList(text);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    askStepUp({
      title: "Move people from the old website",
      needTotp: true,
      run: async (token) => {
        const r = await api<ImportResult>("/admin/legacy-import", {
          method: "POST",
          body: body(users, false),
          stepUpToken: token,
        });
        setDone(r);
        setPreview(null);
        toast.success("People moved to the new system");
      },
    });
  }

  const s = preview?.summary;
  const toMove = s ? s.parents + s.students + s.vendors : 0;
  const vendorCreds = done?.rows.filter((r) => r.vendorId) ?? [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
      <div className="mb-2 flex items-center gap-2">
        <ArrowRightLeft className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">Move people from the old website</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Copies parents and students who signed up on the old website into this system. Old balances
        are not copied, because they were never real money. Everyone gets an email to choose a new
        password.
      </p>

      <ol className="mt-4 space-y-4 text-sm">
        <li>
          <p className="font-medium">1. Get the list from Lovable</p>
          <p className="text-muted-foreground">
            Click the button, open your project in Lovable, paste into the Lovable chat and send.
            Lovable shows a block of text. Copy all of it.
          </p>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(LOVABLE_PROMPT);
              toast.success("Copied. Now paste it into the Lovable chat.");
            }}
            className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-primary/40 px-3 py-1 text-xs text-primary hover:bg-primary/10"
          >
            <ClipboardCopy className="h-3 w-3" /> Copy the message for Lovable
          </button>
        </li>
        <li>
          <p className="font-medium">2. Paste the list here and check it</p>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPreview(null);
            }}
            rows={5}
            placeholder='[{"email": "...", "full_name": "...", ...}]'
            className="mt-2 w-full rounded-xl border border-border bg-background p-3 font-mono text-xs"
          />
          <div className="mt-2 flex flex-wrap gap-4 text-xs">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeVendors}
                onChange={(e) => {
                  setIncludeVendors(e.target.checked);
                  setPreview(null);
                }}
              />
              Also create vendors (each gets a new vendor ID)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={sendInvites}
                onChange={(e) => setSendInvites(e.target.checked)}
              />
              Email everyone a link to choose their new password
            </label>
          </div>
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={check}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />} Check the list (nothing is saved)
          </button>
        </li>
      </ol>

      {preview && (
        <div className="mt-5 space-y-4">
          <p className="text-sm">
            Ready to move <b>{s!.parents}</b> parents, <b>{s!.students}</b> students and{" "}
            <b>{s!.vendors}</b> vendors. <b>{s!.skipped}</b> will not be moved (see why below).
          </p>
          {!preview.emailsWillBeSent && sendInvites && (
            <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs">
              Emails are not set up on the server yet, so nobody will get the "choose your password"
              email. People can still use "Forgot password" once emails are set up.
            </p>
          )}
          {preview.unmatchedSchools.length > 0 && (
            <div className="rounded-xl border border-border p-3 text-xs">
              <p className="mb-2 font-medium">
                These schools from the old website are not set up here. Pick the matching school,
                then click "Check the list" again.
              </p>
              {preview.unmatchedSchools.map((name) => (
                <label key={name} className="mb-1 flex items-center justify-between gap-2">
                  <span className="truncate">{name}</span>
                  <select
                    value={schoolCodes[name] ?? ""}
                    onChange={(e) => setSchoolCodes({ ...schoolCodes, [name]: e.target.value })}
                    className="rounded-lg border border-border bg-background px-2 py-1"
                  >
                    <option value="">Don't move these students</option>
                    {preview.schools.map((sc) => (
                      <option key={sc.code} value={sc.code}>
                        {sc.name} ({sc.code})
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
          <RowsTable rows={preview.rows} />
          <button
            type="button"
            disabled={toMove === 0}
            onClick={moveNow}
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
          >
            Move these {toMove} people now
          </button>
        </div>
      )}

      {done && (
        <div className="mt-5 space-y-4">
          <p className="text-sm">
            Done. Moved <b>{done.summary.parents}</b> parents, <b>{done.summary.students}</b>{" "}
            students and <b>{done.summary.vendors}</b> vendors. Students appear under "Awaiting
            school" until their school approves them.
          </p>
          {vendorCreds.length > 0 && (
            <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 text-xs">
              <p className="mb-2 flex items-center gap-1 font-medium">
                <ShieldAlert className="h-3 w-3" /> Give each vendor their ID and one-time password
                privately. This is shown only once.
              </p>
              {vendorCreds.map((v) => (
                <p key={v.email} className="font-mono">
                  {v.fullName}: {v.vendorId} / {v.temporaryPassword}
                </p>
              ))}
            </div>
          )}
          <RowsTable rows={done.rows} />
        </div>
      )}
    </section>
  );
}

function RowsTable({ rows }: { rows: ImportRow[] }) {
  return (
    <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-xl border border-border">
      {rows.map((r, i) => (
        <div key={`${r.email}-${i}`} className="flex items-start justify-between gap-3 p-2 text-xs">
          <div className="min-w-0">
            <p className="truncate font-medium">
              {r.fullName || r.email} <span className="text-muted-foreground">({r.email})</span>
            </p>
            {r.note && <p className="text-muted-foreground">{r.note}</p>}
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 ${
              r.action === "SKIP" ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary"
            }`}
          >
            {ACTION_LABEL[r.action]}
            {r.schoolCode ? ` · ${r.schoolCode}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}
