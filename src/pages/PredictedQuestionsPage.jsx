import SubjectPicker from "../components/core/SubjectPicker";
import ModelPapersSection from "../components/core/ModelPapersSection";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

export default function PredictedQuestionsPage() {
  const { subject } = useSelectedSubject();

  return (
    <div className={PAGE_CONTAINER}>
      <SubjectPicker />

      {subject ? (
        <ModelPapersSection subjectId={subject.id} className="mt-6" />
      ) : (
        <div className={`${EMPTY_STATE} mt-6`}>Select a subject to generate its model papers.</div>
      )}
    </div>
  );
}
