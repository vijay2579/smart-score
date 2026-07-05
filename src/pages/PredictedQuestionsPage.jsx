import PageShell from "../components/core/PageShell";
import Loader from "../components/core/Loader";
import ModelPapersPanel from "../components/core/ModelPapersPanel";
import ModelPapersHero from "../components/core/ModelPapersHero";
import SubjectPaywall from "../components/core/SubjectPaywall";
import ModelPapersSection from "../components/core/ModelPapersSection";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { EMPTY_STATE } from "../styles/ui";

export default function PredictedQuestionsPage() {
  const { subject } = useSelectedSubject();
  const { hasAccess, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);

  return (
    <PageShell>
      {!subject && <div className={EMPTY_STATE}>Select a subject to generate its model papers.</div>}
      {subject && accessLoading && (
        <div className={`${EMPTY_STATE} flex items-center justify-center`}>
          <Loader label="Checking access…" />
        </div>
      )}
      {subject && !accessLoading && (
        <>
          <ModelPapersPanel>
            {hasAccess ? (
              <ModelPapersSection subjectId={subject.id} />
            ) : (
              <SubjectPaywall subject={subject} pricing={pricing} fullLock />
            )}
          </ModelPapersPanel>
          <ModelPapersHero />
        </>
      )}
    </PageShell>
  );
}
