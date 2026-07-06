import { useEffect, useMemo, useRef, useState } from "react";
import Loader from "../core/Loader";
import { useAuth } from "../../context/AuthContext";
import { useLecturerSettings } from "../../context/LecturerSettingsContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { formatLecturerCollegeName, hasLecturerAccount } from "../../lib/lecturerAccount";
import {
  useGetMyLecturerAnswersQuery,
  useGetPublishedLecturerAnswersForQuestionQuery,
  useRecordLecturerAnswerViewMutation,
  useToggleLecturerAnswerLikeMutation,
} from "../../store/contentApi";
import LecturerAnswerAccordionItem from "./LecturerAnswerAccordionItem";
import "../../styles/component/LecturerAnswersPanel.scss";

function lecturerDisplayName({ profile, lecturer }) {
  return (
    lecturer?.displayName ||
    profile?.display_name ||
    [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
    "Your answer"
  );
}

export default function LecturerAnswersPanel({ questionId, subjectId }) {
  const { profile, lecturer } = useAuth();
  const userId = profile?.id;
  const { lecturerAnswersEnabled, approvalsRequired, isLoading: settingsLoading } = useLecturerSettings();
  const { hasAccess, isPaidSubject, paymentsEnabled, isLoading: accessLoading } = useSubjectAccess(subjectId);
  const { openUpgradeModal } = useUpgradeModal();
  const { subject } = useSelectedSubject();
  const recordedViewsRef = useRef(new Set());
  const [openAnswerId, setOpenAnswerId] = useState(null);

  const skip = !questionId || !lecturerAnswersEnabled;
  const { data: publishedAnswers = [], isLoading: publishedLoading } = useGetPublishedLecturerAnswersForQuestionQuery(
    { questionId, userId },
    { skip },
  );
  const { data: myAnswers = [], isLoading: myAnswersLoading } = useGetMyLecturerAnswersQuery(userId, {
    skip: !userId || !hasLecturerAccount(lecturer),
  });
  const [toggleLike, { isLoading: liking }] = useToggleLecturerAnswerLikeMutation();
  const [recordView] = useRecordLecturerAnswerViewMutation();

  const myAnswer = useMemo(
    () => myAnswers.find((answer) => answer.questionId === questionId) ?? null,
    [myAnswers, questionId],
  );

  const displayAnswers = useMemo(() => {
    const items = [...publishedAnswers];

    if (myAnswer && myAnswer.status !== "published") {
      items.unshift({
        ...myAnswer,
        isOwn: true,
        authorName: lecturerDisplayName({ profile, lecturer }),
        authorBadge: lecturer?.lifetimeBadge ?? "none",
        authorLoyaltyTier: lecturer?.annualLoyaltyTier ?? "none",
        authorTotalPoints: lecturer?.totalPoints ?? 0,
        authorVerified: Boolean(lecturer?.isVerified),
        authorBio: lecturer?.bio?.trim() || "",
        likedByMe: false,
      });
    }

    return items;
  }, [publishedAnswers, myAnswer, profile, lecturer]);

  const canView = hasAccess;
  const isLoading = publishedLoading || (hasLecturerAccount(lecturer) && myAnswersLoading);

  useEffect(() => {
    if (displayAnswers.length === 0) {
      setOpenAnswerId(null);
      return;
    }

    setOpenAnswerId((current) =>
      current && displayAnswers.some((answer) => answer.id === current) ? current : displayAnswers[0].id,
    );
  }, [displayAnswers]);

  useEffect(() => {
    if (!canView || !userId || !openAnswerId) return;

    const openAnswer = displayAnswers.find((answer) => answer.id === openAnswerId);
    if (!openAnswer || openAnswer.isOwn) return;
    if (recordedViewsRef.current.has(openAnswerId)) return;

    recordedViewsRef.current.add(openAnswerId);
    recordView({ answerId: openAnswerId, questionId }).catch(() => {
      recordedViewsRef.current.delete(openAnswerId);
    });
  }, [canView, userId, openAnswerId, questionId, recordView, displayAnswers]);

  if (settingsLoading || skip) return null;
  if (isLoading || accessLoading) {
    return (
      <div className="lecturer-answers-panel lecturer-answers-panel--loading">
        <Loader label="Loading lecturer answers…" />
      </div>
    );
  }
  if (displayAnswers.length === 0) return null;

  const paywallMessage =
    paymentsEnabled && isPaidSubject && !hasAccess
      ? "Unlock this subject to view and like lecturer answers."
      : null;

  async function handleLike(answerId) {
    if (!canView) {
      openUpgradeModal(subject);
      return;
    }
    try {
      await toggleLike({ answerId, questionId }).unwrap();
    } catch {
      // silent for v1
    }
  }

  function handleToggle(answerId) {
    setOpenAnswerId((current) => (current === answerId ? null : answerId));
  }

  return (
    <section className="lecturer-answers-panel" aria-label="Lecturer answers">
      <h4 className="lecturer-answers-panel__title">Lecturer answers</h4>
      {paywallMessage ? <p className="lecturer-answers-panel__paywall">{paywallMessage}</p> : null}
      <div className="lecturer-answer-accordion">
        {displayAnswers.map((answer) => (
          <LecturerAnswerAccordionItem
            key={answer.id}
            answer={answer}
            isOpen={openAnswerId === answer.id}
            onToggle={() => handleToggle(answer.id)}
            canView={answer.isOwn || canView}
            showLike={!answer.isOwn && answer.status === "published"}
            approvalsRequired={approvalsRequired}
            onLike={handleLike}
            liking={liking}
          />
        ))}
      </div>
    </section>
  );
}
