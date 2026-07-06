import { lazy, Suspense } from "react";
import { useAuth } from "../../context/AuthContext";
import { useLecturerSettings } from "../../context/LecturerSettingsContext";
import { hasLecturerAccount } from "../../lib/lecturerAccount";

const LecturerAnswerComposer = lazy(() => import("./LecturerAnswerComposer"));

/** Lecturer-only: rich-text answer submission on a question card. */
export default function LecturerAnswerComposerSlot({ question, subjectId }) {
  const { lecturer } = useAuth();
  const { lecturerAnswersEnabled, isLoading } = useLecturerSettings();

  if (isLoading || !lecturerAnswersEnabled || !hasLecturerAccount(lecturer) || !question?.id || !subjectId) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <LecturerAnswerComposer question={question} subjectId={subjectId} />
    </Suspense>
  );
}
