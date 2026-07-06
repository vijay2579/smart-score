import { lazy, Suspense } from "react";
import { useLecturerSettings } from "../../context/LecturerSettingsContext";

const LecturerAnswersPanel = lazy(() => import("./LecturerAnswersPanel"));

/**
 * Optional student-report extension. Renders nothing when lecturer answers
 * are disabled or settings have not loaded — keeps core report UI unchanged.
 */
export default function LecturerAnswersSlot({ questionId, subjectId }) {
  const { lecturerAnswersEnabled, isLoading } = useLecturerSettings();

  if (isLoading || !lecturerAnswersEnabled || !questionId || !subjectId) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <LecturerAnswersPanel questionId={questionId} subjectId={subjectId} />
    </Suspense>
  );
}
