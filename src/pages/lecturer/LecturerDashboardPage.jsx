import { useMemo, useState } from "react";
import Loader from "../../components/core/Loader";
import AppButton from "../../components/core/AppButton";
import LecturerAnswerPartsEditor from "../../components/core/LecturerAnswerPartsEditor";
import LecturerAnswerBody from "../../components/lecturer/LecturerAnswerBody";
import { useAuth } from "../../context/AuthContext";
import { isActiveLecturer } from "../../lib/lecturerAccount";
import { lecturerHasFullSubjectAccess } from "../../lib/lecturerSubjectAccess";
import { buildAnswerContentJson, emptyAnswerPart } from "../../lib/lecturer/answerParts";
import { useLecturerSettings } from "../../context/LecturerSettingsContext";
import { LIFETIME_BADGE_LABELS, LOYALTY_TIER_LABELS } from "../../config/lecturerDefaults";
import {
  useGetLecturerAnswersForReviewQuery,
  useGetLecturerNotificationsQuery,
  useGetLecturerProfileQuery,
  useGetMyLecturerAnswersQuery,
  useGetMyLecturerPublishedCountQuery,
  useGetMyLecturerSubjectsQuery,
  useMarkLecturerNotificationsReadMutation,
  useReviseLecturerAnswerMutation,
  useSubmitLecturerAnswerMutation,
  useSubmitLecturerReviewMutation,
} from "../../store/contentApi";
import { useToast } from "../../context/ToastContext";
import { BANNER_ERROR, BANNER_WARNING } from "../../styles/ui";
import "../../styles/component/LecturerDashboard.scss";

function AnswerCard({ answer, children }) {
  const parts = answer.contentJson?.parts ?? [];
  return (
    <article className="lecturer-answer-card">
      <header className="lecturer-answer-card__head">
        <div>
          <p className="lecturer-answer-card__meta">
            Question <code>{answer.questionId}</code> · {answer.marksTotal} marks · {answer.status}
          </p>
          <p className="lecturer-answer-card__meta">
            Approvals {answer.approvalCount} · Likes {answer.likeCount}
          </p>
        </div>
        {children}
      </header>
      <div className="lecturer-answer-card__body">
        {parts.length === 0 ? (
          <p className="text-sm text-slate-500">No structured parts.</p>
        ) : (
          <ol className="lecturer-answer-card__parts">
            {parts.map((part, index) => (
              <li key={index}>
                <strong>
                  {part.label || `Part ${index + 1}`}
                  {part.marks != null && part.marks !== "" ? ` (${part.marks} marks)` : ""}
                </strong>
                <LecturerAnswerBody html={part.answer} />
              </li>
            ))}
          </ol>
        )}
        {answer.reviews?.length > 0 ? (
          <div className="lecturer-answer-card__reviews">
            <p className="text-xs font-semibold uppercase text-slate-500">Reviews</p>
            <ul>
              {answer.reviews.map((review) => (
                <li key={review.id}>
                  <span className="font-medium">{review.reviewerName}</span> — {review.status}
                  {review.comment ? `: ${review.comment}` : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </article>
  );
}

export default function LecturerDashboardPage() {
  const { profile, lecturer } = useAuth();
  const userId = profile?.id;
  const canUseLecturerTools = isActiveLecturer(lecturer);
  const { showToast } = useToast();
  const { approvalsRequired, publishedAnswersForFullAccess } = useLecturerSettings();
  const [tab, setTab] = useState("review");

  const { data: lecturerProfile } = useGetLecturerProfileQuery(userId, { skip: !userId });
  const { data: subjects = [] } = useGetMyLecturerSubjectsQuery(userId, { skip: !userId });
  const { data: publishedCount = 0 } = useGetMyLecturerPublishedCountQuery(userId, { skip: !userId });
  const isVerifiedActive = isActiveLecturer(lecturer);
  const hasFullSubjectAccess =
    isVerifiedActive ||
    lecturerHasFullSubjectAccess({
      publishedCount,
      threshold: publishedAnswersForFullAccess,
    });
  const subjectIds = useMemo(() => subjects.map((s) => s.subjectId), [subjects]);

  const { data: reviewQueue = [], isLoading: reviewLoading } = useGetLecturerAnswersForReviewQuery(
    { userId, subjectIds },
    { skip: !userId || subjectIds.length === 0 },
  );
  const { data: myAnswers = [], isLoading: myLoading } = useGetMyLecturerAnswersQuery(userId, { skip: !userId });
  const { data: notifications = [] } = useGetLecturerNotificationsQuery(userId, { skip: !userId });

  const [submitAnswer, { isLoading: submitting }] = useSubmitLecturerAnswerMutation();
  const [reviseAnswer, { isLoading: revising }] = useReviseLecturerAnswerMutation();
  const [submitReview, { isLoading: reviewing }] = useSubmitLecturerReviewMutation();
  const [markRead] = useMarkLecturerNotificationsReadMutation();

  const [questionId, setQuestionId] = useState("");
  const [parts, setParts] = useState([emptyAnswerPart()]);
  const [reviseTarget, setReviseTarget] = useState(null);
  const [reviewComments, setReviewComments] = useState({});

  async function handleSubmitAnswer() {
    if (!questionId.trim()) {
      showToast("Enter a question ID.", { type: "error" });
      return;
    }
    const contentJson = buildAnswerContentJson(parts);
    if (contentJson.parts.length === 0) {
      showToast("Write an answer.", { type: "error" });
      return;
    }
    try {
      if (reviseTarget) {
        await reviseAnswer({
          answerId: reviseTarget,
          contentJson,
          marksTotal: 0,
        }).unwrap();
        showToast("Answer revised and sent back for review.");
        setReviseTarget(null);
      } else {
        await submitAnswer({ questionId: questionId.trim(), contentJson, marksTotal: 0 }).unwrap();
        showToast("Answer submitted for peer review.");
      }
      setQuestionId("");
      setParts([emptyAnswerPart()]);
    } catch {
      showToast("Couldn't submit answer.", { type: "error" });
    }
  }

  async function handleReview(answerId, status) {
    try {
      await submitReview({
        answerId,
        status,
        comment: reviewComments[answerId] ?? null,
      }).unwrap();
      showToast(status === "approved" ? "Approval recorded." : "Feedback sent.");
    } catch {
      showToast("Couldn't submit review.", { type: "error" });
    }
  }

  const unreadCount = notifications.filter((n) => !n.readAt).length;

  return (
    <div className="lecturer-dashboard mx-auto max-w-5xl p-6 lg:p-8">
      <header className="lecturer-dashboard__header">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Lecturer hub</h1>
          <p className="mt-1 text-sm text-slate-500">
            Submit marks-aware answers, review peers, and track points. You can also add answers directly on any
            question while browsing. Publishing requires {approvalsRequired} approvals from other lecturers in your
            subject.
          </p>
        </div>
        {lecturerProfile ? (
          <div className="lecturer-dashboard__stats">
            <p>
              <span>{lecturerProfile.totalPoints}</span> points
            </p>
            <p>{LIFETIME_BADGE_LABELS[lecturerProfile.lifetimeBadge] ?? "—"}</p>
            <p>{LOYALTY_TIER_LABELS[lecturerProfile.annualLoyaltyTier] ?? "—"}</p>
          </div>
        ) : null}
      </header>

      {!canUseLecturerTools ? (
        <div className={`${BANNER_WARNING} mb-4`} role="status">
          Your lecturer account is <strong>pending verification</strong>. Submitting and reviewing answers unlocks
          once an administrator verifies you. Until then you can browse with free preview limits.
        </div>
      ) : null}

      {!hasFullSubjectAccess ? (
        <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2.5 text-sm text-slate-700" role="status">
          <strong className="text-slate-900">Subject browse access:</strong>{" "}
          {publishedCount} / {publishedAnswersForFullAccess} published answers visible to students, or get verified
          by an administrator for immediate full access.
        </div>
      ) : (
        <div className="mb-4 rounded-lg border border-emerald-100 bg-emerald-50/70 px-3 py-2.5 text-sm text-emerald-900" role="status">
          Full browse access is unlocked for your subject specializations
          {isVerifiedActive ? " (verified lecturer)" : ""}.
        </div>
      )}

      {subjects.length === 0 ? (
        <p className={BANNER_ERROR}>No subject specializations assigned. Contact an administrator.</p>
      ) : (
        <p className="mb-4 text-xs text-slate-500">
          Specializations: {subjects.map((s) => s.subjectName).join(", ")}
        </p>
      )}

      <div className="lecturer-dashboard__tabs">
        {[
          ["review", `Review queue (${reviewQueue.length})`],
          ["mine", `My answers (${myAnswers.length})`],
          ["submit", reviseTarget ? "Revise answer" : "Submit answer"],
          ["notifications", `Notifications${unreadCount ? ` (${unreadCount})` : ""}`],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "is-active" : ""}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "review" ? (
        !canUseLecturerTools ? (
          <p className="text-sm text-slate-500">Review queue unlocks after verification.</p>
        ) : reviewLoading ? (
          <Loader label="Loading review queue…" />
        ) : reviewQueue.length === 0 ? (
          <p className="text-sm text-slate-500">No answers waiting for your review.</p>
        ) : (
          <div className="space-y-4">
            {reviewQueue.map((answer) => (
              <AnswerCard key={answer.id} answer={answer}>
                <div className="lecturer-review-actions">
                  <textarea
                    placeholder="Optional comment…"
                    value={reviewComments[answer.id] ?? ""}
                    onChange={(event) =>
                      setReviewComments((prev) => ({ ...prev, [answer.id]: event.target.value }))
                    }
                    rows={2}
                  />
                  <div className="flex flex-wrap gap-2">
                    <AppButton
                      type="button"
                      size="sm"
                      className="w-auto"
                      disabled={reviewing}
                      onClick={() => handleReview(answer.id, "approved")}
                    >
                      Approve
                    </AppButton>
                    <AppButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="w-auto"
                      disabled={reviewing}
                      onClick={() => handleReview(answer.id, "suggestion")}
                    >
                      Suggest
                    </AppButton>
                    <AppButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="w-auto"
                      disabled={reviewing}
                      onClick={() => handleReview(answer.id, "changes_requested")}
                    >
                      Request changes
                    </AppButton>
                  </div>
                </div>
              </AnswerCard>
            ))}
          </div>
        )
      ) : null}

      {tab === "mine" ? (
        myLoading ? (
          <Loader label="Loading your answers…" />
        ) : myAnswers.length === 0 ? (
          <p className="text-sm text-slate-500">You haven't submitted any answers yet.</p>
        ) : (
          <div className="space-y-4">
            {myAnswers.map((answer) => (
              <AnswerCard key={answer.id} answer={answer}>
                {answer.status === "revisions_requested" ? (
                  <AppButton
                    type="button"
                    size="sm"
                    className="w-auto"
                    onClick={() => {
                      setReviseTarget(answer.id);
                      setQuestionId(answer.questionId);
                      setParts(answer.contentJson?.parts?.length ? answer.contentJson.parts : [emptyAnswerPart()]);
                      setTab("submit");
                    }}
                  >
                    Revise
                  </AppButton>
                ) : null}
              </AnswerCard>
            ))}
          </div>
        )
      ) : null}

      {tab === "submit" ? (
        !canUseLecturerTools ? (
          <p className="text-sm text-slate-500">Answer submission unlocks after verification.</p>
        ) : (
        <section className="lecturer-submit-form">
          <label className="block text-xs font-semibold text-slate-500">Question ID</label>
          <input
            type="text"
            value={questionId}
            onChange={(event) => setQuestionId(event.target.value)}
            disabled={Boolean(reviseTarget)}
            className="mb-4 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            placeholder="Paste question UUID from a report or question page"
          />
          <LecturerAnswerPartsEditor parts={parts} onChange={setParts} onImageError={(message) => showToast(message, { type: "error" })} />
          <div className="mt-4 flex gap-2">
            <AppButton
              type="button"
              size="sm"
              className="w-auto px-5"
              onClick={handleSubmitAnswer}
              disabled={submitting || revising}
            >
              {submitting || revising ? "Saving…" : reviseTarget ? "Submit revision" : "Submit for review"}
            </AppButton>
            {reviseTarget ? (
              <AppButton
                type="button"
                variant="secondary"
                size="sm"
                className="w-auto"
                onClick={() => {
                  setReviseTarget(null);
                  setQuestionId("");
                  setParts([emptyAnswerPart()]);
                }}
              >
                Cancel revise
              </AppButton>
            ) : null}
          </div>
        </section>
        )
      ) : null}

      {tab === "notifications" ? (
        <section>
          {unreadCount > 0 ? (
            <div className="mb-3 flex justify-end">
              <AppButton type="button" size="sm" className="w-auto" onClick={() => markRead(userId)}>
                Mark all read
              </AppButton>
            </div>
          ) : null}
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500">No notifications yet.</p>
          ) : (
            <ul className="lecturer-notifications">
              {notifications.map((item) => (
                <li key={item.id} className={item.readAt ? "is-read" : ""}>
                  <p className="font-semibold text-slate-800">{item.title}</p>
                  {item.body ? <p className="text-sm text-slate-600">{item.body}</p> : null}
                  <p className="text-xs text-slate-400">{new Date(item.createdAt).toLocaleString()}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
