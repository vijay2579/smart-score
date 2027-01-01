import { useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import AdminSettingsCard from "./AdminSettingsCard";
import { useToast } from "../../context/ToastContext";
import {
  useAdminGrantPredictedQuestionsAccessMutation,
  useAdminReviewPredictedQrOrderMutation,
  useAdminRevokePredictedQuestionsAccessMutation,
  useGetAdminPredictedQuestionsManagementQuery,
  useSearchAdminStudentsForPredictedAccessQuery,
} from "../../store/contentApi";

function UsersCheckIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="m16 11 2 2 4-4" />
    </svg>
  );
}

function tierLabel(tier) {
  return tier === "questions_with_answers" ? "Questions + 10-Mark Answers" : "Questions Only";
}

function formatDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(iso);
  }
}

export default function PredictedQuestionsManualAccessCard({ subjects = [] }) {
  const { showToast } = useToast();
  const { data: management, isLoading } = useGetAdminPredictedQuestionsManagementQuery(50);

  const [studentQuery, setStudentQuery] = useState("");
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedTier, setSelectedTier] = useState("questions_with_answers");
  const [validityDays, setValidityDays] = useState("");
  const [note, setNote] = useState("");

  const { data: searchedStudents = [], isFetching: isSearching } =
    useSearchAdminStudentsForPredictedAccessQuery(
      { query: studentQuery, limit: 12 },
      { skip: studentQuery.trim().length < 2 },
    );

  const [reviewQrOrder, { isLoading: isReviewing }] = useAdminReviewPredictedQrOrderMutation();
  const [grantAccess, { isLoading: isGranting }] = useAdminGrantPredictedQuestionsAccessMutation();
  const [revokeAccess, { isLoading: isRevoking }] = useAdminRevokePredictedQuestionsAccessMutation();

  const grants = management?.grants ?? [];
  const pendingQrOrders = useMemo(() => {
    const list = management?.orders ?? [];
    return list.filter((order) => order.status === "qr_pending");
  }, [management]);

  const sortedSubjects = useMemo(() => {
    return [...subjects].sort((a, b) =>
      String(a.full_name || a.canonical_name || "").localeCompare(
        String(b.full_name || b.canonical_name || ""),
      ),
    );
  }, [subjects]);

  async function handleReviewOrder(orderId, action, accessTier = null) {
    try {
      await reviewQrOrder({ orderId, action, accessTier }).unwrap();
      showToast(
        action === "approve"
          ? "QR payment approved and Predicted Questions access enabled."
          : "QR payment request rejected.",
      );
    } catch (error) {
      showToast(error?.message || "Could not update QR request.", { type: "error" });
    }
  }

  async function handleManualGrant(event) {
    event.preventDefault();
    if (!selectedStudent?.id || !selectedSubjectId) {
      showToast("Select both a student and a subject first.", { type: "error" });
      return;
    }

    try {
      await grantAccess({
        userId: selectedStudent.id,
        subjectId: selectedSubjectId,
        accessTier: selectedTier,
        paymentMethod: "qr_manual",
        validityDays: validityDays ? Number(validityDays) : null,
        note,
      }).unwrap();
      showToast(`Enabled ${tierLabel(selectedTier)} for ${selectedStudent.full_name || selectedStudent.email}.`);
      setNote("");
      setValidityDays("");
    } catch (error) {
      showToast(error?.message || "Could not grant Predicted Questions access.", {
        type: "error",
      });
    }
  }

  async function handleRevoke(userId, subjectId) {
    try {
      await revokeAccess({ userId, subjectId }).unwrap();
      showToast("Access revoked.");
    } catch (error) {
      showToast(error?.message || "Could not revoke access.", { type: "error" });
    }
  }

  return (
    <AdminSettingsCard
      tone="emerald"
      icon={UsersCheckIcon}
      compact
      defaultMinimized={pendingQrOrders.length === 0}
      title="Predicted Questions QR approvals & manual unlocks"
      description="Approve student UPI QR payment requests or manually enable Questions Only / Questions + Answers access"
      minimizedDescription={`${pendingQrOrders.length} pending QR requests · ${grants.length} active unlocks`}
    >
      <div className="space-y-4 px-3 py-3 text-[12px] leading-snug">
        <div>
          <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Pending UPI QR Requests ({pendingQrOrders.length})
          </h3>
          {isLoading ? (
            <p className="text-[11px] text-slate-500">Loading requests…</p>
          ) : pendingQrOrders.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
              No pending QR payment requests right now.
            </p>
          ) : (
            <div className="space-y-2">
              {pendingQrOrders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-slate-900">
                      {order.student_name}
                      {order.student_email ? (
                        <span className="ml-1.5 font-normal text-slate-600">({order.student_email})</span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-slate-700">
                      <strong>{order.subject_name}</strong> · {tierLabel(order.access_tier)} ·{" "}
                      <strong>₹{order.amount_total}</strong>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      UTR: <code>{order.upi_reference || "Not provided"}</code>
                      {order.student_note ? ` · Note: ${order.student_note}` : ""} ·{" "}
                      {formatDate(order.created_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <AppButton
                      type="button"
                      size="xs"
                      className="h-6 w-auto px-2.5 text-[10px]"
                      disabled={isReviewing}
                      onClick={() => handleReviewOrder(order.id, "approve", order.access_tier)}
                    >
                      Approve ({order.access_tier === "questions_with_answers" ? "Q + Ans" : "Q Only"})
                    </AppButton>
                    <AppButton
                      type="button"
                      variant="secondary"
                      size="xs"
                      className="h-6 w-auto px-2.5 text-[10px]"
                      disabled={isReviewing}
                      onClick={() => handleReviewOrder(order.id, "reject")}
                    >
                      Reject
                    </AppButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={handleManualGrant}
          className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
        >
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
            Manually Enable Access (QR / Contact Us)
          </h3>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-slate-700">
                1. Find student (name, email, phone, or USN)
              </label>
              <input
                type="text"
                value={studentQuery}
                onChange={(event) => setStudentQuery(event.target.value)}
                placeholder="Type at least 2 characters…"
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
              {selectedStudent ? (
                <div className="flex items-center justify-between rounded bg-emerald-50 px-2 py-1 text-[11px] text-emerald-900">
                  <span>
                    Selected: <strong>{selectedStudent.full_name}</strong> ({selectedStudent.email || selectedStudent.phone})
                  </span>
                  <button
                    type="button"
                    className="ml-2 text-emerald-700 underline"
                    onClick={() => setSelectedStudent(null)}
                  >
                    Clear
                  </button>
                </div>
              ) : null}
              {studentQuery.trim().length >= 2 && !selectedStudent ? (
                <div className="max-h-36 overflow-y-auto rounded-md border border-slate-200 bg-white">
                  {isSearching ? (
                    <p className="px-2 py-1.5 text-[11px] text-slate-500">Searching…</p>
                  ) : searchedStudents.length === 0 ? (
                    <p className="px-2 py-1.5 text-[11px] text-slate-500">No matching students.</p>
                  ) : (
                    searchedStudents.map((stu) => (
                      <button
                        key={stu.id}
                        type="button"
                        onClick={() => {
                          setSelectedStudent(stu);
                          setStudentQuery(stu.email || stu.full_name || "");
                        }}
                        className="flex w-full flex-col border-b border-slate-100 px-2 py-1.5 text-left text-[11px] hover:bg-emerald-50"
                      >
                        <strong className="text-slate-900">{stu.full_name}</strong>
                        <span className="text-slate-500">
                          {[stu.email, stu.phone, stu.usn].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-slate-700">2. Select Subject</label>
              <select
                value={selectedSubjectId}
                onChange={(event) => setSelectedSubjectId(event.target.value)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900 focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Choose a subject…</option>
                {sortedSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.full_name || sub.canonical_name}
                    {sub.canonical_name ? ` (${sub.canonical_name})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="flex flex-col gap-0.5">
              <span className="text-[11px] font-semibold text-slate-700">3. Access Tier</span>
              <select
                value={selectedTier}
                onChange={(event) => setSelectedTier(event.target.value)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900"
              >
                <option value="questions">Questions Only</option>
                <option value="questions_with_answers">Questions + 10-Mark Answers</option>
              </select>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[11px] font-semibold text-slate-700">Validity days (optional)</span>
              <input
                type="number"
                min="1"
                value={validityDays}
                onChange={(event) => setValidityDays(event.target.value)}
                placeholder="Default (180)"
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[11px] font-semibold text-slate-700">UTR / Admin Note</span>
              <input
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="e.g. GPay UTR 4012…"
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <AppButton
              type="submit"
              size="xs"
              className="h-7 w-auto px-3 text-[11px]"
              disabled={isGranting || !selectedStudent?.id || !selectedSubjectId}
            >
              {isGranting ? "Enabling…" : "Enable Predicted Questions Access"}
            </AppButton>
          </div>
        </form>

        <div>
          <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
            Active Unlocks ({grants.length})
          </h3>
          {grants.length === 0 ? (
            <p className="text-[11px] text-slate-500">No active Predicted Questions unlocks yet.</p>
          ) : (
            <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-2.5 py-1.5 font-semibold">Student</th>
                    <th className="px-2.5 py-1.5 font-semibold">Subject</th>
                    <th className="px-2.5 py-1.5 font-semibold">Tier</th>
                    <th className="px-2.5 py-1.5 font-semibold">Via</th>
                    <th className="px-2.5 py-1.5 font-semibold">Expires</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {grants.map((grant) => (
                    <tr key={grant.id} className="border-t border-slate-100">
                      <td className="px-2.5 py-1.5">
                        <div className="font-semibold text-slate-900">{grant.student_name}</div>
                        <div className="text-[10px] text-slate-500">{grant.student_email}</div>
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-800">{grant.subject_name}</td>
                      <td className="px-2.5 py-1.5">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            grant.access_tier === "questions_with_answers"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {tierLabel(grant.access_tier)}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-600">{grant.payment_method}</td>
                      <td className="px-2.5 py-1.5 text-slate-600">{formatDate(grant.expires_at)}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        <button
                          type="button"
                          disabled={isRevoking}
                          onClick={() => handleRevoke(grant.user_id, grant.subject_id)}
                          className="text-[11px] font-semibold text-red-600 hover:underline disabled:opacity-50"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminSettingsCard>
  );
}
