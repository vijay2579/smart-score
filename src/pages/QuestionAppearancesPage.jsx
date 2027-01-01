import { Fragment, useEffect, useMemo } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import AdSenseSlot from "../components/core/AdSenseSlot";
import BookmarkButton from "../components/core/BookmarkButton";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionText from "../components/core/QuestionText";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { ROUTES } from "../routes/paths";
import { useGetQuestionAppearancesQuery } from "../store/contentApi";
import { getAppearanceMatchScore } from "../utils/appearanceMatch";
import { formatPaperLabel } from "../utils/examVariant";
import { isSubjectPreviewLocked } from "../utils/subjectAccessDisplay";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/StudentDetailPages.scss";
import "../styles/core/QuestionCard.scss";
import "../styles/pages/QuestionAppearancesPage.scss";

function metadataValue(value) {
  if (value == null || value === "") return null;
  return String(value);
}

function appearanceMetadata(appearance, question) {
  const paper = appearance.question_paper;
  const exam = metadataValue(formatPaperLabel(paper));
  const date = metadataValue(paper?.exam_date ?? paper?.examDate ?? paper?.date);
  const questionNumber = metadataValue(appearance.question_number);
  const scheme = metadataValue(appearance.scheme_year);
  const marks = metadataValue(appearance.marks ?? question?.marks);
  const matchScore = getAppearanceMatchScore(appearance, question);
  const match = matchScore == null ? null : `${Math.round(matchScore * 100)}%`;

  return [
    exam && { label: "Exam", value: exam },
    date && { label: "Date", value: date },
    questionNumber && { label: "Question", value: questionNumber },
    scheme && { label: "Scheme", value: `${scheme} scheme` },
    marks && { label: "Marks", value: marks },
    match && { label: "Match", value: match },
  ].filter(Boolean);
}

function parseSchemeIdsParam(raw) {
  if (!raw) return [];
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function preserveSubjectQuery(searchParams, selection = {}) {
  const next = new URLSearchParams();
  const branchVal = searchParams.get("branch")?.trim() || (selection.branchId ? String(selection.branchId) : "");
  const semVal = searchParams.get("sem")?.trim() || (selection.semester != null ? String(selection.semester) : "");
  const subjectVal = searchParams.get("subject")?.trim() || (selection.subjectId ? String(selection.subjectId) : "");
  if (branchVal) next.set("branch", branchVal);
  if (semVal) next.set("sem", semVal);
  if (subjectVal) next.set("subject", subjectVal);
  const qs = next.toString();
  return qs ? `?${qs}` : "";
}

export default function QuestionAppearancesPage() {
  const { questionId: rawQuestionId } = useParams();
  const questionId = rawQuestionId ? decodeURIComponent(rawQuestionId) : "";
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { branchId, semester, subject } = useSelectedSubject();

  const stateQuestion = location.state?.question ?? null;
  const returnTo = typeof location.state?.returnTo === "string" ? location.state.returnTo : "";
  const returnLabel =
    typeof location.state?.returnLabel === "string" && location.state.returnLabel.trim()
      ? location.state.returnLabel.trim()
      : "Back to questions";

  const schemeIds = useMemo(() => {
    if (Array.isArray(location.state?.schemeIds) && location.state.schemeIds.length > 0) {
      return location.state.schemeIds;
    }
    return parseSchemeIdsParam(searchParams.get("schemes"));
  }, [location.state?.schemeIds, searchParams]);

  const subjectId = stateQuestion?.subject_id ?? subject?.id ?? searchParams.get("subject");
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subjectId);
  const previewLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });

  const { data, isFetching, isError, refetch } = useGetQuestionAppearancesQuery(
    { questionId, schemeIds },
    { skip: !questionId || previewLocked },
  );

  const appearances = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  const primaryQuestion = useMemo(() => {
    if (stateQuestion) return stateQuestion;
    const first = appearances[0];
    if (!first) return null;
    return {
      id: questionId,
      subject_id: subjectId,
      question_text: first.question_text || "",
      content: first.content ?? null,
      marks: first.marks ?? null,
      occurrence_count: appearances.length,
    };
  }, [appearances, questionId, stateQuestion, subjectId]);

  const uniqueSchemes = useMemo(() => {
    const years = new Set();
    for (const item of appearances) {
      if (item?.scheme_year) years.add(String(item.scheme_year));
    }
    return [...years].sort();
  }, [appearances]);

  const totalAppearances = primaryQuestion?.occurrence_count ?? appearances.length;
  const subjectQuery = preserveSubjectQuery(searchParams, {
    branchId,
    semester,
    subjectId: subjectId || subject?.id,
  });
  const fallbackBackPath = returnTo || `${ROUTES.mostAppeared}${subjectQuery}`;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [questionId]);

  function handleBack() {
    if (returnTo && window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(fallbackBackPath);
  }

  const hasLoadedContent = !isFetching && !isError && !previewLocked && (Boolean(primaryQuestion?.question_text) || appearances.length > 0);
  const showInfeedAd = hasLoadedContent && appearances.length >= 3;

  return (
    <PageShell className="question-appearances-page">
      <div className="student-back-bar">
        <button
          type="button"
          className="student-back-btn"
          onClick={handleBack}
          data-testid="appearances-back-button"
        >
          ← {returnLabel}
        </button>
        {subject ? (
          <span className="student-back-meta">{subjectDisplayName(subject)}</span>
        ) : null}
      </div>

      <header className="student-detail-hero">
        <div>
          <p className="student-detail-hero__eyebrow">Exam history</p>
          <h1 className="student-detail-hero__title">Previous appearances</h1>
          <p className="student-detail-hero__sub">
            Review every past VTU exam session where this question appeared, including exam date, question number, scheme, marks, and exact wording.
          </p>
        </div>
        <div className="student-detail-hero__badges">
          {totalAppearances > 0 ? (
            <span className="student-detail-hero__badge">
              Appeared {totalAppearances}×
            </span>
          ) : null}
          {primaryQuestion?.marks != null ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {primaryQuestion.marks} Marks
            </span>
          ) : null}
          {primaryQuestion?.topic_name ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {primaryQuestion.topic_name}
            </span>
          ) : null}
          {uniqueSchemes.length > 0 ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {uniqueSchemes.join(" & ")} scheme
            </span>
          ) : null}
        </div>
      </header>

      {primaryQuestion?.question_text ? (
        <section className="question-appearances-page__question-card" aria-label="Selected question">
          <div className="question-appearances-page__question-head">
            <span className="previous-appearances__question-label">Selected question</span>
            {questionId ? <BookmarkButton questionId={questionId} prominent /> : null}
          </div>
          <QuestionText
            text={primaryQuestion.question_text}
            content={primaryQuestion.content}
            marks={primaryQuestion.marks}
            questionId={questionId}
            subjectId={subjectId}
            size="sm"
            showFigures
            className="previous-appearances__question-text"
          />
        </section>
      ) : null}

      {previewLocked ? (
        <div className="mt-4">
          <SubjectPaywall subject={subject} pricing={pricing} variant="preview" />
        </div>
      ) : isFetching ? (
        <div className="previous-appearances__state question-appearances-page__state" role="status" aria-live="polite">
          <Loader size="md" label="Loading exam history…" />
        </div>
      ) : isError ? (
        <div className="previous-appearances__state previous-appearances__state--error question-appearances-page__state" role="alert">
          <strong>We couldn&apos;t load previous appearances.</strong>
          <p>Please try again. Your question access has not changed.</p>
          <button type="button" className="previous-appearances__retry" onClick={refetch}>
            Try again
          </button>
        </div>
      ) : (
        <>
          {hasLoadedContent ? (
            <AdSenseSlot
              placement="top"
              slotOrder={1}
              contextKey={`appearances-top:${questionId}`}
            />
          ) : null}

          <section className="question-appearances-page__history" aria-labelledby="appearances-history-heading">
            <div className="question-appearances-page__section-head">
              <h2 id="appearances-history-heading" className="question-appearances-page__section-title">
                Past paper timeline
              </h2>
              {appearances.length > 0 ? (
                <span className="question-appearances-page__section-count">
                  {appearances.length} recorded {appearances.length === 1 ? "appearance" : "appearances"}
                </span>
              ) : null}
            </div>

            {appearances.length === 0 ? (
              <p className="previous-appearances__state question-card__history-empty question-appearances-page__state">
                No paper-level history recorded yet for this question.
              </p>
            ) : (
              <div className="previous-appearances__list question-appearances-page__list">
                {appearances.map((appearance, index) => {
                  const metadata = appearanceMetadata(appearance, primaryQuestion);
                  const paperId = appearance.question_paper_id ?? appearance.question_paper?.id ?? null;
                  return (
                    <Fragment key={appearance.id ?? `${paperId ?? "appearance"}-${index}`}>
                      <article className="question-card__history-item question-appearances-page__item">
                        <div className="question-appearances-page__item-top">
                          <span className="question-appearances-page__item-index">
                            Appearance #{index + 1}
                          </span>
                          {paperId ? (
                            <Link
                              to={`${ROUTES.browsePaper}/${encodeURIComponent(paperId)}${subjectQuery}`}
                              className="question-appearances-page__paper-link"
                            >
                              Open full paper →
                            </Link>
                          ) : null}
                        </div>

                        {metadata.length > 0 ? (
                          <dl className="question-card__history-meta" aria-label={`Appearance ${index + 1} metadata`}>
                            {metadata.map((item) => (
                              <div className="question-card__history-field" key={`${item.label}-${item.value}`}>
                                <dt>{item.label}</dt>
                                <dd>{item.value}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : null}

                        <div className="question-card__history-wording">
                          <span className="question-card__history-wording-label">Question wording</span>
                          <QuestionText
                            text={appearance.question_text || primaryQuestion?.question_text}
                            content={appearance.content}
                            marks={appearance.marks ?? primaryQuestion?.marks}
                            size="sm"
                            showFigures
                            className="question-card__history-text"
                          />
                        </div>
                      </article>

                      {showInfeedAd && index === 1 ? (
                        <AdSenseSlot
                          placement="infeed"
                          slotOrder={2}
                          contextKey={`appearances-mid:${questionId}`}
                        />
                      ) : null}
                    </Fragment>
                  );
                })}
              </div>
            )}
          </section>

          <StudentStudyNextBar mode="subject" />

          {hasLoadedContent ? (
            <AdSenseSlot
              placement="bottom"
              slotOrder={3}
              contextKey={`appearances-bottom:${questionId}`}
            />
          ) : null}
        </>
      )}
    </PageShell>
  );
}
