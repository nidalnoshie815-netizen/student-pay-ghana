// Login, sign-up and profile, backed by the Studentpay backend API.
// The exported names and the Guardian shape are kept so existing pages keep working.
//
// What is cached in localStorage is only a display snapshot (name, role) so pages can
// render instantly. It is never trusted: every request is checked by the API, and the
// snapshot is cleared as soon as the API says the session is gone.

import {
  api,
  ApiError,
  refreshSession,
  setAccessToken,
  stepUp,
  type ApiRole,
  type Child,
  type Me,
} from "@/lib/api";

export type Role = "parent" | "student" | "vendor" | "admin";

export interface StudentLink {
  /** For parents: the linked student's account id (from the API). */
  studentId: string;
  school: string;
  name?: string;
  grade?: string;
  linkId?: string;
}

export interface Guardian {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  /** Students: their own account id. */
  studentId: string;
  students: StudentLink[];
  createdAt: number;
  role?: Role;
  apiRole?: ApiRole;
  vendorId?: string;
  businessName?: string;
  suspended?: boolean;
  schoolId?: string | null;
  schoolApproved?: boolean;
  hasWalletPin?: boolean;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  emailVerified?: boolean;
  cashOutEnabled?: boolean;
  avatarDataUrl?: string;
  address?: string;
  occupation?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  preferredLanguage?: string;
  dateOfBirth?: string;
}

const SESSION_KEY = "studentpay_session_v3";
// Old keys from the demo version. Removed on load so fake balances/sessions disappear.
const LEGACY_KEYS = [
  "studentpay_guardian_session_v2",
  "studentpay_guardian_session_v1",
  "studentpay_guardians_v1",
  "studentpay_guardian_pin_v1",
  "studentpay_pending_students_v1",
  "studentpay_state_v1",
  "studentpay_vendor_ledger_v1",
  "studentpay_wallet_qr_v1",
];

export function roleFromApi(r: ApiRole): Role {
  switch (r) {
    case "STUDENT":
      return "student";
    case "VENDOR":
      return "vendor";
    case "SCHOOL_ADMIN":
    case "SUPER_ADMIN":
      return "admin";
    default:
      return "parent";
  }
}

function emitAuth() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("studentpay:auth"));
}

function setSessionCache(g: Guardian | null) {
  if (typeof window === "undefined") return;
  if (g) localStorage.setItem(SESSION_KEY, JSON.stringify(g));
  else localStorage.removeItem(SESSION_KEY);
  emitAuth();
}

export function getSession(): Guardian | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Guardian) : null;
  } catch {
    return null;
  }
}

function toGuardian(me: Me, children: Child[] = []): Guardian {
  return {
    ...readExtras(me.id),
    id: me.id,
    fullName: me.fullName,
    email: me.email ?? "",
    phone: me.phone ?? "",
    studentId: me.role === "STUDENT" ? me.id : (children[0]?.id ?? ""),
    students: children.map((c) => ({
      studentId: c.id,
      name: c.fullName,
      school: c.schoolName ?? "",
      linkId: c.linkId,
    })),
    createdAt: new Date(me.createdAt).getTime(),
    role: roleFromApi(me.role),
    apiRole: me.role,
    vendorId: me.vendorId ?? undefined,
    businessName: me.vendor?.businessName,
    cashOutEnabled: me.vendor?.cashOutEnabled,
    schoolId: me.schoolId,
    schoolApproved: me.schoolApproved,
    hasWalletPin: me.hasWalletPin,
    mustChangePassword: me.mustChangePassword,
    twoFactorEnabled: me.twoFactorEnabled,
    emailVerified: me.emailVerified,
  };
}

/** Loads the current user from the API and refreshes the cached snapshot. */
export async function refreshCache(): Promise<Guardian | null> {
  try {
    const me = await api<Me>("/users/me");
    const children =
      me.role === "PARENT" && me.emailVerified
        ? await api<Child[]>("/guardians/children").catch(() => [])
        : [];
    const g = toGuardian(me, children);
    setSessionCache(g);
    return g;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 0)) {
      if (e.status === 401) setSessionCache(null);
      return e.status === 0 ? getSession() : null;
    }
    throw e;
  }
}

let _authInit = false;
export function initAuth() {
  if (_authInit || typeof window === "undefined") return;
  _authInit = true;
  for (const k of LEGACY_KEYS) localStorage.removeItem(k);
  window.addEventListener("studentpay:logged-out", () => setSessionCache(null));
  // On page load the access token is gone (it lives in memory); the refresh cookie brings it back.
  void (async () => {
    if (await refreshSession()) await refreshCache().catch(() => null);
    else setSessionCache(null);
  })();
}

// ---------- Sign up / Sign in ----------

/**
 * Students and parents can sign up. Vendors cannot: a Studentpay admin creates vendor
 * accounts and gives the vendor their vendor ID. Admin accounts are never self-created.
 */
export async function signUp(input: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  role: "parent" | "student";
  schoolCode?: string;
}): Promise<{ message: string }> {
  const phone = input.phone?.replace(/[\s-]/g, "");
  return api<{ message: string }>("/auth/register", {
    method: "POST",
    anonymous: true,
    body: {
      email: input.email.trim().toLowerCase(),
      password: input.password,
      fullName: input.fullName.trim(),
      role: input.role === "student" ? "STUDENT" : "PARENT",
      ...(input.role === "student" ? { schoolCode: input.schoolCode?.trim().toUpperCase() } : {}),
      ...(phone ? { phone } : {}),
    },
  });
}

/**
 * Log in with email (students, parents, admins) or vendor ID (vendors).
 * Throws ApiError with code TOTP_REQUIRED when a 2FA code is needed.
 */
export async function signIn(
  identifier: { email?: string; vendorId?: string },
  password: string,
  totpCode?: string,
): Promise<Guardian> {
  const res = await api<{ accessToken: string }>("/auth/login", {
    method: "POST",
    anonymous: true,
    body: {
      ...(identifier.vendorId
        ? { vendorId: identifier.vendorId.trim().toUpperCase() }
        : { email: (identifier.email ?? "").trim().toLowerCase() }),
      password,
      ...(totpCode ? { totpCode } : {}),
    },
  });
  setAccessToken(res.accessToken);
  const g = await refreshCache();
  if (!g) throw new Error("Could not load your account");
  return g;
}

export async function signOut(): Promise<void> {
  try {
    await api("/auth/logout", { method: "POST", body: {} });
  } catch {
    // Logging out locally is still right even if the server can't be reached.
  }
  setAccessToken(null);
  setSessionCache(null);
}

/** Kept for compatibility. Admin accounts are created by Studentpay on the server. */
export async function ensureAdminSeed(): Promise<void> {
  return;
}

/** Google sign-in is not supported by the Studentpay API. */
export async function signInWithGoogle(): Promise<Guardian> {
  throw new Error("Google sign-in is not available. Use your email and password.");
}
export async function completeGoogleSignIn(): Promise<Guardian | null> {
  return null;
}

export async function verifyEmail(token: string) {
  return api<{ message: string }>("/auth/verify-email", {
    method: "POST",
    anonymous: true,
    body: { token },
  });
}

export async function resendVerification(email: string) {
  return api<{ message: string }>("/auth/resend-verification", {
    method: "POST",
    anonymous: true,
    body: { email: email.trim().toLowerCase() },
  });
}

// ---------- Profile ----------

export async function updateProfile(input: { fullName: string; phone: string }): Promise<Guardian> {
  const phone = input.phone.replace(/[\s-]/g, "");
  await api("/users/me", {
    method: "PATCH",
    body: { fullName: input.fullName.trim(), phone: phone || null },
  });
  const g = await refreshCache();
  return g!;
}

/** Optional profile details the backend does not store; kept on this device only. */
export type ProfileExtras = Pick<
  Guardian,
  | "avatarDataUrl"
  | "address"
  | "occupation"
  | "dateOfBirth"
  | "emergencyName"
  | "emergencyPhone"
  | "preferredLanguage"
>;
const extrasKey = (id: string) => `studentpay_profile_extras_v1:${id}`;

function readExtras(id: string): ProfileExtras {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(extrasKey(id)) ?? "{}") as ProfileExtras;
  } catch {
    return {};
  }
}

export async function updateProfileFull(
  input: { fullName: string; phone: string } & ProfileExtras,
): Promise<Guardian> {
  const { fullName, phone, ...extras } = input;
  const current = getSession();
  if (current && typeof window !== "undefined") {
    localStorage.setItem(extrasKey(current.id), JSON.stringify(extras));
  }
  return updateProfile({ fullName, phone });
}

/** Parents link a child with the one-time code the student creates in their app. */
export async function linkChild(code: string) {
  await api("/guardians/links", { method: "POST", body: { code: code.trim().toUpperCase() } });
  return refreshCache();
}

export async function unlinkChild(linkId: string) {
  await api(`/guardians/links/${linkId}`, { method: "DELETE" });
  return refreshCache();
}

/** Students create a code (valid 15 minutes) to give to a parent. */
export async function createLinkCode() {
  return api<{ code: string; expiresAt: string }>("/guardians/link-codes", { method: "POST" });
}

// ---------- Password ----------

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await api("/auth/change-password", { method: "POST", body: input });
  // The API logs out every device after a password change.
  setAccessToken(null);
  setSessionCache(null);
}

export async function requestPasswordReset(email: string): Promise<{ email: string }> {
  const normalized = email.trim().toLowerCase();
  await api("/auth/forgot-password", {
    method: "POST",
    anonymous: true,
    body: { email: normalized },
  });
  return { email: normalized };
}

/** Uses the token from the emailed reset link. */
export async function resetPassword(input: { token: string; newPassword: string }): Promise<void> {
  await api("/auth/reset-password", {
    method: "POST",
    anonymous: true,
    body: { token: input.token, newPassword: input.newPassword },
  });
}

// ---------- Wallet PIN (students) ----------

/** Sets the 4-digit PIN used to approve vendor payments. Needs the account password. */
export async function setWalletPin(input: {
  password?: string;
  totpCode?: string;
  newPin: string;
}) {
  const token = await stepUp({ password: input.password, totpCode: input.totpCode });
  await api("/users/me/wallet-pin", {
    method: "PUT",
    stepUpToken: token,
    body: { pin: input.newPin },
  });
  await refreshCache();
}

// ---------- Admin ----------

export interface AdminUser {
  id: string;
  email: string | null;
  vendorId: string | null;
  fullName: string;
  role: ApiRole;
  status: "ACTIVE" | "DISABLED" | "DELETED";
  schoolId: string | null;
  schoolApproved: boolean;
  createdAt: string;
}

export async function listAllUsers(): Promise<AdminUser[]> {
  const out: AdminUser[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 20; i++) {
    const page: { items: AdminUser[]; nextCursor: string | null } = await api(
      `/admin/users?limit=100${cursor ? `&cursor=${cursor}` : ""}`,
    );
    out.push(...page.items);
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return out;
}

export async function setUserSuspended(id: string, suspended: boolean): Promise<void> {
  await api(`/admin/users/${id}/${suspended ? "disable" : "enable"}`, { method: "POST" });
}
