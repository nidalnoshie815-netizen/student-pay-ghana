// Real wallet data from the Studentpay API, shaped for the existing UI components.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type LedgerItem, type Paged, type WalletBalance } from "@/lib/api";
import type { Guardian } from "@/lib/guardian-auth";
import type { StudentAccount, Transaction, TxCategory } from "@/lib/mock-store";

const SELECTED_CHILD_KEY = "studentpay_selected_child";

/** The student whose wallet is shown: the student themself, or the parent's chosen child. */
export function useSelectedStudent(guardian: Guardian | null) {
  const [selected, setSelected] = useState<string | null>(() =>
    typeof window === "undefined" ? null : localStorage.getItem(SELECTED_CHILD_KEY),
  );
  useEffect(() => {
    if (selected) localStorage.setItem(SELECTED_CHILD_KEY, selected);
  }, [selected]);
  if (!guardian) return { student: null, setSelected };
  if (guardian.role === "student") {
    return {
      student: { studentId: guardian.id, name: guardian.fullName, school: "" },
      setSelected,
    };
  }
  const kids = guardian.students ?? [];
  const pick = kids.find((k) => k.studentId === selected) ?? kids[0] ?? null;
  return {
    student: pick
      ? { studentId: pick.studentId, name: pick.name ?? "", school: pick.school }
      : null,
    setSelected,
  };
}

export function useWalletBalance(studentId: string | null | undefined) {
  return useQuery({
    queryKey: ["wallet", studentId],
    enabled: !!studentId,
    queryFn: () => api<WalletBalance>(`/wallets/students/${studentId}`),
    refetchInterval: 20_000,
  });
}

export function useWalletHistory(studentId: string | null | undefined, limit = 50) {
  return useQuery({
    queryKey: ["wallet-history", studentId, limit],
    enabled: !!studentId,
    queryFn: () =>
      api<Paged<LedgerItem>>(`/wallets/students/${studentId}/transactions?limit=${limit}`),
    refetchInterval: 20_000,
  });
}

function categoryFor(item: LedgerItem): TxCategory {
  switch (item.type) {
    case "CASH_OUT":
      return "POS Withdrawal";
    case "TRANSFER":
      return "Transfer";
    case "TOPUP":
      return "Wallet Funding";
    default:
      return item.amount > 0 ? "Wallet Funding" : "Vendor Payment";
  }
}

/** Converts an API ledger entry to the Transaction shape the existing UI renders. */
export function toTransaction(
  item: LedgerItem,
  student: { studentId: string; name: string },
): Transaction {
  return {
    id: item.id,
    type: item.amount > 0 ? "deposit" : "withdrawal",
    amount: Math.abs(item.amount) / 100,
    studentId: student.studentId,
    studentName: student.name,
    note: item.description ?? undefined,
    category: categoryFor(item),
    status: "completed",
    createdAt: new Date(item.createdAt).getTime(),
  };
}

export function toAccount(
  student: { studentId: string; name: string; school: string },
  balancePesewas: number,
  guardian: Guardian,
): StudentAccount {
  return {
    studentId: student.studentId,
    studentName: student.name,
    school: student.school,
    balance: balancePesewas / 100,
    parentName: guardian.fullName,
    parentPhone: guardian.phone,
  };
}

/** Everything a wallet screen needs: chosen student, account summary and history. */
export function useWalletView(guardian: Guardian | null, limit = 50) {
  const { student, setSelected } = useSelectedStudent(guardian);
  const balanceQ = useWalletBalance(student?.studentId);
  const historyQ = useWalletHistory(student?.studentId, limit);
  const transactions = useMemo(
    () => (student ? (historyQ.data?.items ?? []).map((i) => toTransaction(i, student)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [historyQ.data, student?.studentId],
  );
  const account = useMemo<StudentAccount>(
    () =>
      guardian && student
        ? toAccount(student, balanceQ.data?.balance ?? 0, guardian)
        : {
            studentId: "",
            studentName: "No child linked yet",
            school: "",
            balance: 0,
            parentName: "",
            parentPhone: "",
          },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [guardian?.id, student?.studentId, balanceQ.data],
  );
  return { student, setSelected, account, transactions, balanceQ, historyQ };
}
