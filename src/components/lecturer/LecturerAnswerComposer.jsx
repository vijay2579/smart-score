import { useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import LecturerAnswerModal from "./LecturerAnswerModal";
import { useAuth } from "../../context/AuthContext";
import { useLecturerSettings } from "../../context/LecturerSettingsContext";
import { useToast } from "../../context/ToastContext";
import { lecturerDbErrorMessage } from "../../lib/lecturer/dbErrors";
import { isActiveLecturer } from "../../lib/lecturerAccount";
import {
  buildAnswerContentJson,
  formatAnswerStatus,
  initialAnswerPartsFromQuestion,
} from "../../lib/lecturer/answerParts";
import {
  useGetMyLecturerAnswersQuery,
  useGetMyLecturerSubjectsQuery,
  useReviseLecturerAnswerMutation,
  useSubmitLecturerAnswerMutation,
} from "../../store/contentApi";
import "../../styles/component/LecturerAnswerComposer.scss";

const REVISABLE_STATUSES = new Set(["pending_review", "revisions_requested"]);

export default function LecturerAnswerComposer({ question, subjectId }) {
  const { profile, lecturer } = useAuth();
  const userId = profile?.id;
  const { showToast } = useToast();
  const { approvalsRequired } = useLecturerSettings();
  const [modalOpen, setModalOpen] = useState(false);
  const [parts, setParts] = useState(() => initialAnswerPartsFromQuestion());

  const canSubmit = isActiveLecturer(lecturer);
  const { data: subjects = [] } = useGetMyLecturerSubjectsQuery(userId, { skip: !userId || !canSubmit });
  const specializes = subjects.some((row) => row.subjectId === subjectId);

  const {
    data: myAnswers = [],
    refetch: refetchMyAnswers,
  } = useGetMyLecturerAnswersQuery(userId, {
    skip: !userId || !canSubmit,
  });

  const existingAnswer = useMemo(
    () => myAnswers.find((answer) => answer.questionId === question.id) ?? null,
    [myAnswers, question.id],
  );

  const canRevise = existingAnswer && REVISABLE_STATUSES.has(existingAnswer.status);
  const showWrite = !existingAnswer;

  const [submitAnswer, { isLoading: submitting }] = useSubmitLecturerAnswerMutation();
  const [reviseAnswer, { isLoading: revising }] = useReviseLecturerAnswerMutation();

  const marksTotal = useMemo(() => Number(question?.marks) || 0, [question?.marks]);
  const busy = submitting || revising;

  if (!userId || !question?.id || !subjectId || !canSubmit || !specializes) return null;
  if (!showWrite && !canRevise) return null;

  function openModal() {
    if (canRevise && existingAnswer?.contentJson?.parts?.length) {
      setParts(existingAnswer.contentJson.parts);
    } else {
      setParts(initialAnswerPartsFromQuestion());
    }
    setModalOpen(true);
  }

  function closeModal() {
    if (busy) return;
    setModalOpen(false);
    setParts(initialAnswerPartsFromQuestion());
  }

  async function handleSubmit(latestParts = parts) {
    const contentJson = buildAnswerContentJson(latestParts);
    if (contentJson.parts.length === 0) {
      showToast("Write an answer or add an image.", { type: "error" });
      return;
    }

    try {
      if (canRevise) {
        await reviseAnswer({
          answerId: existingAnswer.id,
          contentJson,
          marksTotal,
          questionId: question.id,
        }).unwrap();

        await refetchMyAnswers();
        showToast("Answer revised and sent back for review.");
        setModalOpen(false);
      } else if (existingAnswer) {
        showToast(`You already have a ${formatAnswerStatus(existingAnswer.status)} answer for this question.`, {
          type: "error",
        });
      } else {
        await submitAnswer({
          questionId: question.id,
          contentJson,
          marksTotal,
        }).unwrap();

        await refetchMyAnswers();
        showToast("Answer submitted for peer review.");
        setModalOpen(false);
        setParts(initialAnswerPartsFromQuestion());
      }
    } catch (error) {
      showToast(lecturerDbErrorMessage(error) || "Couldn't submit answer. Check your lecturer status and try again.", {
        type: "error",
      });
    }
  }

  return (
    <>
      <div className="lecturer-answer-composer lecturer-answer-composer--inline" aria-label="Lecturer answer actions">
        {showWrite ? (
          <AppButton type="button" size="sm" className="w-auto" onClick={openModal}>
            Write answer
          </AppButton>
        ) : null}
        {canRevise ? (
          <AppButton type="button" size="sm" className="w-auto" onClick={openModal}>
            Revise answer
          </AppButton>
        ) : null}
      </div>

      <LecturerAnswerModal
        open={modalOpen}
        onClose={closeModal}
        question={question}
        parts={parts}
        onPartsChange={setParts}
        busy={busy}
        canRevise={canRevise}
        canSubmit={canSubmit}
        existingAnswer={existingAnswer}
        approvalsRequired={approvalsRequired}
        onSubmit={handleSubmit}
        onImageError={(message) => showToast(message, { type: "error" })}
        onPreviewEmpty={(message) => showToast(message, { type: "error" })}
      />
    </>
  );
}
