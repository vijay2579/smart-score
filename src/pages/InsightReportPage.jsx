import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionCard from "../components/core/QuestionCard";
import QuestionSetAnalyticsReport from "../components/core/QuestionSetAnalyticsReport";
import SearchQueryPanel from "../components/core/SearchQueryPanel";
import { useAuth } from "../hooks/useAuth";
import { INSIGHTS_TITLE, ROUTES } from "../routes/paths";
import { useGetSearchInsightByIdQuery } from "../store/contentApi";
import { daysUntil, formatDate } from "../utils/date";
import {
  buildQuestionPriorityTiers,
  mergeAiQuestionPriorities,
  sortQuestionsByPriority,
} from "../utils/questionSetAnalytics";
import { CONTENT_CARD_QUESTIONS, EMPTY_STATE } from "../styles/ui";
import "../styles/component/InsightsPage.scss";

export default function InsightReportPage() {
  const { reportId } = useParams();
  const { user } = useAuth();
  const { data: report, isLoading, error } = useGetSearchInsightByIdQuery(
    { userId: user?.id, reportId },
    { skip: !user?.id || !reportId },
  );

  const errorMessage =
    error?.message || (error ? "Couldn't load this report." : null);
  const daysLeft = report ? daysUntil(report.expiresAt) : null;

  const reportMeta = report
    ? [
        formatDate(report.createdAt),
        daysLeft != null
          ? daysLeft === 0
            ? "expires today"
            : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const prioritizedQuestions = useMemo(() => {
    if (!report?.questions?.length) return [];
    const base = buildQuestionPriorityTiers(report.questions);
    const order = mergeAiQuestionPriorities(base, report?.aiReport?.questionPriorities).order;
    return sortQuestionsByPriority(report.questions, order);
  }, [report]);

  return (
    <PageShell>
      <div className="insights-page insights-page--detail">
        <Link to={ROUTES.insights} className="insights-page__back">
          ← Back to {INSIGHTS_TITLE}
        </Link>

        {isLoading && (
          <div className="insights-page__loader">
            <Loader label="Loading report…" size="md" />
          </div>
        )}

        {errorMessage && !isLoading && (
          <div className={EMPTY_STATE}>
            <p>{errorMessage}</p>
            <p className="insights-page__empty-hint">
              Reports expire after 7 days. Run a new search to generate a fresh one.
            </p>
          </div>
        )}

        {!isLoading && report && (
          <>
            <SearchQueryPanel
              syllabusText={report.syllabusText}
              subjectName={report.subjectName}
              extractedTopics={report.extractedTopics}
              extractedKeywords={report.extractedKeywords}
              meta={reportMeta}
              className="insights-page__query"
            />

            <QuestionSetAnalyticsReport
              questions={report.questions}
              aiReport={report.aiReport}
              extractedTopics={report.extractedTopics}
              extractedKeywords={report.extractedKeywords}
              subjectLabel={report.subjectName}
              className="insights-page__report"
            />

            {report.questions.length > 0 ? (
              <>
                <p className="insights-page__count">
                  {report.questionCount} matched question
                  {report.questionCount === 1 ? "" : "s"} · sorted high → low priority
                </p>
                <div className={`${CONTENT_CARD_QUESTIONS} question-list`}>
                  {prioritizedQuestions.map((question, index) => (
                    <QuestionCard
                      key={question.id}
                      question={question}
                      rank={index + 1}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div className={EMPTY_STATE}>No questions were saved in this report.</div>
            )}
          </>
        )}
      </div>
    </PageShell>
  );
}
