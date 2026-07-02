import { useState } from "react";
import SubjectPicker from "../components/core/SubjectPicker";
import ModelPapersSection from "../components/core/ModelPapersSection";
import { EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

export default function PredictedQuestionsPage() {
  const [subject, setSubject] = useState(null);

  return (
    <div className={PAGE_CONTAINER}>
      <SubjectPicker onChange={setSubject} />

      {subject ? (
        <ModelPapersSection subjectId={subject.id} className="mt-6" />
      ) : (
        <div className={`${EMPTY_STATE} mt-6`}>Pick a subject above to see its AI-generated model papers.</div>
      )}
    </div>
  );
}
