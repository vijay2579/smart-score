import { useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import { ADMIN_PAGE_SIZE } from "../../components/admin/adminTableUtils";
import Loader from "../../components/core/Loader";
import StarRating from "../../components/core/StarRating";
import {
  useGetAdminFeedbackQuery,
  useGetAdminFeedbackSummaryQuery,
  useGetAdminRatingsQuery,
} from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE, PAGE_SHELL } from "../../styles/ui";
import { formatDate } from "../../utils/date";
import "../../styles/component/AdminFeedbackPage.scss";

const CATEGORY_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "suggestion", label: "Suggestions" },
  { value: "complaint", label: "Complaints" },
  { value: "other", label: "Other" },
];

const CATEGORY_LABELS = {
  suggestion: "Suggestion",
  complaint: "Complaint",
  other: "Other",
};

function userName(user) {
  if (!user) return "—";
  return user.full_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || "—";
}

export default function AdminFeedbackPage() {
  const [feedbackPage, setFeedbackPage] = useState(1);
  const [ratingsPage, setRatingsPage] = useState(1);
  const [category, setCategory] = useState("all");

  const { data: summary, isFetching: summaryLoading } = useGetAdminFeedbackSummaryQuery();
  const { data: feedbackData, isFetching: feedbackLoading } = useGetAdminFeedbackQuery({
    page: feedbackPage,
    pageSize: ADMIN_PAGE_SIZE,
    category,
  });
  const { data: ratingsData, isFetching: ratingsLoading } = useGetAdminRatingsQuery({
    page: ratingsPage,
    pageSize: ADMIN_PAGE_SIZE,
  });

  const feedbackRows = feedbackData?.rows ?? [];
  const feedbackTotal = feedbackData?.totalCount ?? 0;
  const ratingRows = ratingsData?.rows ?? [];
  const ratingsTotal = ratingsData?.totalCount ?? 0;

  return (
    <div className={`admin-feedback-page ${PAGE_SHELL}`}>
      <header className="admin-feedback-page__header">
        <h1 className="admin-feedback-page__title">Feedback & ratings</h1>
        <p className="admin-feedback-page__lead">
          Student ratings (one per user) and open-ended suggestions or complaints.
        </p>
      </header>

      {summaryLoading ? (
        <Loader label="Loading summary…" />
      ) : (
        <div className="admin-feedback-page__summary">
          <div className="admin-feedback-page__stat">
            <p className="admin-feedback-page__stat-label">Average rating</p>
            <p className="admin-feedback-page__stat-value">
              {summary?.averageRating != null ? `${summary.averageRating}/5` : "—"}
            </p>
          </div>
          <div className="admin-feedback-page__stat">
            <p className="admin-feedback-page__stat-label">Ratings submitted</p>
            <p className="admin-feedback-page__stat-value">{summary?.totalRatings ?? 0}</p>
          </div>
          <div className="admin-feedback-page__stat">
            <p className="admin-feedback-page__stat-label">Feedback messages</p>
            <p className="admin-feedback-page__stat-value">{summary?.totalFeedback ?? 0}</p>
          </div>
        </div>
      )}

      <section className="admin-feedback-page__section">
        <div className="admin-feedback-page__section-head">
          <h2 className="admin-feedback-page__section-title">Messages</h2>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setFeedbackPage(1);
            }}
            className="admin-feedback-page__filter"
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {feedbackLoading ? (
          <Loader label="Loading feedback…" className="py-6" />
        ) : feedbackRows.length === 0 ? (
          <div className={EMPTY_STATE}>No feedback yet.</div>
        ) : (
          <div className="admin-feedback-page__list">
            {feedbackRows.map((row) => (
              <article key={row.id} className="admin-feedback-page__item">
                <div className="admin-feedback-page__item-meta">
                  <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>
                    {CATEGORY_LABELS[row.category] ?? row.category}
                  </span>
                  <span>{formatDate(row.created_at)}</span>
                  <span>{userName(row.user)}</span>
                  {row.user?.phone && <span>{row.user.phone}</span>}
                </div>
                <p className="admin-feedback-page__item-message">{row.message}</p>
              </article>
            ))}
          </div>
        )}

        <AdminPagination
          page={feedbackPage}
          pageSize={ADMIN_PAGE_SIZE}
          totalCount={feedbackTotal}
          onPageChange={setFeedbackPage}
        />
      </section>

      <section className="admin-feedback-page__section">
        <h2 className="admin-feedback-page__section-title">Individual ratings</h2>

        {ratingsLoading ? (
          <Loader label="Loading ratings…" className="py-6" />
        ) : ratingRows.length === 0 ? (
          <div className={EMPTY_STATE}>No ratings yet.</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">Rating</th>
                  <th className="px-4 py-3 font-semibold">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {ratingRows.map((row) => (
                  <tr key={row.user_id} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-3 text-slate-800">
                      <div>{userName(row.user)}</div>
                      {row.user?.phone && (
                        <div className="text-xs text-slate-500">{row.user.phone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StarRating value={row.rating} disabled size="sm" />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(row.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <AdminPagination
          page={ratingsPage}
          pageSize={ADMIN_PAGE_SIZE}
          totalCount={ratingsTotal}
          onPageChange={setRatingsPage}
        />
      </section>
    </div>
  );
}
