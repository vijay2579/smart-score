import Loader from "../components/core/Loader";
import SubjectAccessBadge from "../components/core/SubjectAccessBadge";
import SubjectPaywall from "../components/core/SubjectPaywall";
import SubjectPicker from "../components/core/SubjectPicker";
import ModelPapersSection from "../components/core/ModelPapersSection";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

export default function PredictedQuestionsPage() {
  const { subject } = useSelectedSubject();
  const { hasAccess, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);

  return (
    <div className={PAGE_CONTAINER}>
      <SubjectPicker />
      {subject && (
        <div className="mt-2">
          <SubjectAccessBadge subjectId={subject.id} />
        </div>
      )}

      {!subject && <div className={`${EMPTY_STATE} mt-6`}>Select a subject to generate its model papers.</div>}
      {subject && accessLoading && (
        <div className={`${EMPTY_STATE} mt-6 flex items-center justify-center`}>
          <Loader label="Checking access…" />
        </div>
      )}
      {subject && !accessLoading && hasAccess && <ModelPapersSection subjectId={subject.id} className="mt-6" />}
      {subject && !accessLoading && !hasAccess && (
        <SubjectPaywall subject={subject} pricing={pricing} fullLock className="mt-6" />
      )}
    </div>
  );
}
