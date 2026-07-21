import { Link } from "react-router-dom";
import SubjectPaywall from "./SubjectPaywall";
import PredictedExamPaperProofSection from "./PredictedExamPaperProofSection";
import PredictedExamNextSection from "./PredictedExamNextSection";
import { useAuth } from "../../context/AuthContext";
import { subjectDisplayName } from "../../utils/subjectDisplay";
import { useGetPapersForSubjectQuery, useGetPredictionRetrospectiveAnalysisQuery } from "../../store/contentApi";
import { PREDICTION_ANALYSIS_LABEL, ROUTES } from "../../routes/paths";
import {
  buildPredictedExamInsufficientDataMessage,
  hasEnoughDataForPredictedExam,
} from "../../utils/predictedExamPaper";
import { isMustPrepareReportReady } from "../../utils/predictionAnalysis";
import "../../styles/component/DashboardOverview.scss";
import "../../styles/core/ModelPapersSection.scss";
import "../../styles/component/PredictedExamPaperIntro.scss";

const PREVIEW_ROWS = [
  {
    rank: 1,
    marks: 10,
    topic: "Core concept",
    text: "Explain the key properties with a worked example from past papers…",
  },
  {
    rank: 2,
    marks: 8,
    topic: "Repeat topic",
    text: "Compare and contrast the two approaches frequently asked in previous exams…",
  },
  {
    rank: 3,
    marks: 5,
    topic: "High-yield unit",
    text: "Define the term and list the steps used in a standard exam answer…",
  },
  {
    rank: 4,
    marks: 10,
    topic: "Past favourite",
    text: "Draw the diagram and annotate the parts examiners expect every time…",
  },
];

export default function PredictedExamPaperLocked({ subject, pricing }) {
  const { session, loading: authLoading } = useAuth();
  const subjectLabel = subjectDisplayName(subject);
  const subjectId = subject?.id;

  const { data: completedPapers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });
  const { data: analysis, isFetching: analysisLoading } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId, schemeIds: [] },
    { skip: !subjectId || authLoading || !session?.access_token },
  );
  const completedPaperCount = completedPapers.length;
  const hasEnoughData = hasEnoughDataForPredictedExam(completedPaperCount);
  const showInsufficientData = !papersLoading && !hasEnoughData;
  const reportReady = isMustPrepareReportReady(analysis);
  const showReportPrompt =
    hasEnoughData && !showInsufficientData && !analysisLoading && !reportReady;

  return (
    <section className="dashboard-hub predicted-exam-lock" aria-label="Must-prepare questions preview">
      {hasEnoughData && reportReady ? <PredictedExamPaperProofSection subjectId={subjectId} /> : null}

      {showInsufficientData && (
        <div className="model-papers-section__empty dashboard-spotlight dashboard-spotlight--empty" role="status">
          <p className="dashboard-spotlight__empty-text model-papers-section__empty-message">
            {buildPredictedExamInsufficientDataMessage(completedPaperCount)}
          </p>
        </div>
      )}

      {showReportPrompt && (
        <div className="model-papers-section__empty dashboard-spotlight dashboard-spotlight--empty" role="status">
          <p className="dashboard-spotlight__empty-text model-papers-section__empty-message">
            Generate your {PREDICTION_ANALYSIS_LABEL} report for this subject first — must-prepare questions unlock here
            once that report is ready.
          </p>
          <Link to={ROUTES.predictionAnalysis} className="app-btn app-btn--primary app-btn--sm mt-3">
            Open {PREDICTION_ANALYSIS_LABEL}
          </Link>
        </div>
      )}

      {!showInsufficientData && hasEnoughData && reportReady && (
        <PredictedExamNextSection
          subjectId={subjectId}
          questionCount={40}
          analysisReady
          className="predicted-exam-lock__next"
        >
          <div className="predicted-exam-lock__preview" aria-hidden="true">
            <ul className="predicted-exam-lock__preview-list">
              {PREVIEW_ROWS.map((row) => (
                <li key={row.rank} className="predicted-exam-lock__preview-row">
                  <span className="predicted-exam-lock__preview-rank">{row.rank}</span>
                  <div className="predicted-exam-lock__preview-body">
                    <div className="predicted-exam-lock__preview-meta">
                      <span>{row.topic}</span>
                      <span>{row.marks} marks</span>
                    </div>
                    <p className="predicted-exam-lock__preview-text">{row.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <span className="predicted-exam-lock__preview-fade" />
          </div>

          <SubjectPaywall
            subject={subject}
            pricing={pricing}
            fullLock
            className="predicted-exam-lock__paywall"
            title={`Unlock must-prepare questions for ${subjectLabel}`}
            description={`See all 40 ranked questions for ${subjectLabel}, plus the full paper archive and premium reports.`}
          />
        </PredictedExamNextSection>
      )}
    </section>
  );
}
