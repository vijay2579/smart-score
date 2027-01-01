import PageShell from "../components/core/PageShell";
import PublicPredictionView from "../components/predictionAnalysis/PublicPredictionView";
import Loader from "../components/core/Loader";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import PredictedExamPaperLocked from "../components/core/PredictedExamPaperLocked";
import ModelPapersSection from "../components/core/ModelPapersSection";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { AI_PREDICTED_QUESTIONS_LABEL } from "../routes/paths";
import { EMPTY_STATE } from "../styles/ui";
import "../styles/component/PredictedQuestionsPage.scss";

function SignedInPredictedQuestionsPage() {
  const { subject } = useSelectedSubject();
  const { hasAccess, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);

  return (
    <PageShell className="predicted-questions-page">
      {!subject && (
        <div className={EMPTY_STATE}>
          Select a subject to view {AI_PREDICTED_QUESTIONS_LABEL.toLowerCase()}.
        </div>
      )}
      {subject && accessLoading && (
        <div className={`${EMPTY_STATE} flex items-center justify-center`}>
          <Loader label="Checking access…" />
        </div>
      )}
      {subject && !accessLoading && (
        hasAccess ? (
          <>
            <AdSenseSlot placement="top" slotOrder={1} contextKey={`predicted:${subject.id}`} />
            <ModelPapersSection subjectId={subject.id} />
            <StudentStudyNextBar mode="subject" />
            <AdSenseSlot placement="bottom" slotOrder={2} contextKey={`predicted:${subject.id}`} />
          </>
        ) : (
          <PredictedExamPaperLocked subject={subject} pricing={pricing} />
        )
      )}
    </PageShell>
  );
}

export default function PredictedQuestionsPage() {
  const { user, loading } = useAuth();
  if (user && loading) return <Loader size="lg" centered label="Loading your account…" />;
  return user ? <SignedInPredictedQuestionsPage /> : <PublicPredictionView upcoming />;
}
