import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useSubjectAccess } from "./useSubjectAccess";
import {
  useGeneratePredictionAnalysisMutation,
  useGetPredictionRetrospectiveAnalysisQuery,
} from "../store/contentApi";
import {
  buildPredictionReportFailedToast,
  buildPredictionReportReadyToast,
  canGeneratePredictionReport,
  extractPredictionReportErrorMessage,
  getPredictionCurrentExamLabel,
  hasPredictionPreviewData,
  isDefinitivePredictionGenerateRejection,
  isPredictionAiGenerating,
  isPredictionAiReady,
  isPredictionPreviewLocked,
  isPredictionRegenerateAction,
  isPredictionReportStale,
  isTransientPredictionReportError,
} from "../utils/predictionAnalysis";
import {
  clearPredictionGeneratingStarted,
  isPersistedPredictionGenerating,
  markPredictionGeneratingStarted,
  resolvePredictionGeneratingStartedAt,
} from "../utils/predictionAnalysisCountdown";
import {
  beginPredictionGenerationSession,
  clearPredictionReportToasts,
  endPredictionGenerationSession,
  hasPredictionGenerationSession,
  toastPredictionReportOutcome,
} from "../utils/predictionAnalysisToasts";

// Status-only polls while AI runs — keep sparse for Supabase free-plan Edge quotas.
const AI_POLL_INTERVAL_MS = 20_000;

function buildAnalysisQueryKey(subjectId, schemeIds = []) {
  return `${subjectId ?? ""}:${[...schemeIds].sort().join(",")}`;
}

export default function usePredictionAnalysisGenerate() {
  const { profile, session, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const isAdmin = Boolean(profile?.is_admin);
  const { subject } = useSelectedSubject();
  // Scheme filter is hidden on this page; a stale selection from another route can
  // shrink alias_ids to zero and falsely report prior_paper_count: 0.
  const schemeIds = useMemo(() => [], []);
  const {
    hasAccess: hasPredictionAccess,
    isPaidSubject,
    paymentsEnabled,
    isLoading: accessLoading,
    pricing,
  } = useSubjectAccess(subject?.id);
  const previewLocked = isPredictionPreviewLocked({
    paymentsEnabled,
    isPaidSubject,
    hasAccess: hasPredictionAccess,
  });
  const [pollMs, setPollMs] = useState(0);
  const [generateError, setGenerateError] = useState(null);
  const [generatePending, setGeneratePending] = useState(false);
  const [awaitingReport, setAwaitingReport] = useState(false);
  const [isQuerySwitchPending, setIsQuerySwitchPending] = useState(false);
  const seenGeneratingRef = useRef(false);
  const queryKeyRef = useRef("");

  const analysisQueryKey = useMemo(
    () => buildAnalysisQueryKey(subject?.id, schemeIds),
    [subject?.id, schemeIds],
  );

  const {
    data: analysis,
    isFetching,
    isLoading,
    error,
    refetch,
  } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId: subject?.id, schemeIds },
    {
      skip: !subject?.id || authLoading || !session?.access_token || accessLoading,
      pollingInterval: pollMs,
    },
  );

  const [generatePredictionAnalysis, { isLoading: isInvokingGenerate }] =
    useGeneratePredictionAnalysisMutation();

  const reportReady = isPredictionAiReady(analysis);
  const aiGenerating = !isQuerySwitchPending && isPredictionAiGenerating(analysis);
  const persistedGenerating = Boolean(
    subject?.id
    && isPersistedPredictionGenerating(subject.id)
    && !reportReady
    && analysis?.ai_status !== "failed",
  );
  const hasActiveGenerationSession =
    awaitingReport || hasPredictionGenerationSession(subject?.id);
  // Never keep the generating UI once the report is ready — awaitingReport
  // must not outlive a successful poll/refetch.
  const isReportGenerating =
    !reportReady
    && (
      aiGenerating
      || isInvokingGenerate
      || generatePending
      || persistedGenerating
      || awaitingReport
    );
  const isAnalysisBusy = isQuerySwitchPending || isReportGenerating;

  useEffect(() => {
    if (!subject?.id) {
      queryKeyRef.current = "";
      setIsQuerySwitchPending(false);
      return;
    }

    if (queryKeyRef.current && queryKeyRef.current !== analysisQueryKey) {
      setIsQuerySwitchPending(true);
      setGeneratePending(false);
      setGenerateError(null);
      seenGeneratingRef.current = false;
      setAwaitingReport(false);
      endPredictionGenerationSession(subject.id);
    }

    queryKeyRef.current = analysisQueryKey;
  }, [analysisQueryKey, subject?.id]);

  useEffect(() => {
    if (!subject?.id || awaitingReport) return;
    if (isPredictionAiReady(analysis)) return;
    if (isPredictionAiGenerating(analysis) || isPersistedPredictionGenerating(subject.id)) {
      setAwaitingReport(true);
      beginPredictionGenerationSession(subject.id);
    }
  }, [subject?.id, analysis, awaitingReport]);

  useEffect(() => {
    if (!isQuerySwitchPending) return;
    if (isFetching || isLoading) return;
    setIsQuerySwitchPending(false);
  }, [isQuerySwitchPending, isFetching, isLoading]);

  // Background poll fetches must not blank the page / restart loading UI.
  const isSubjectLoading = Boolean(
    subject?.id
    && (
      accessLoading
      || isQuerySwitchPending
      || isLoading
      || (isFetching && !analysis && !isReportGenerating)
    ),
  );
  const displayAnalysis = isSubjectLoading ? null : analysis;

  const showReportContent =
    Boolean(subject?.id) &&
    !isSubjectLoading &&
    hasPredictionPreviewData(displayAnalysis, { requireAiReport: true }) &&
    !isAnalysisBusy;
  const showIdleState = Boolean(subject?.id) && !isSubjectLoading && !showReportContent && !isAnalysisBusy;

  const aiStatus = analysis?.ai_status ?? null;
  useEffect(() => {
    const shouldPoll =
      Boolean(subject?.id)
      && aiStatus !== "ready"
      && (isReportGenerating || hasActiveGenerationSession || aiStatus === "generating");
    setPollMs(shouldPoll ? AI_POLL_INTERVAL_MS : 0);
  }, [subject?.id, isReportGenerating, hasActiveGenerationSession, aiStatus]);

  useEffect(() => {
    if (aiGenerating || isInvokingGenerate || generatePending || hasActiveGenerationSession) {
      seenGeneratingRef.current = true;
    }
  }, [aiGenerating, isInvokingGenerate, generatePending, hasActiveGenerationSession]);

  useEffect(() => {
    if (!generatePending) return;
    if (isInvokingGenerate || aiGenerating) return;
    if (seenGeneratingRef.current || generateError) {
      setGeneratePending(false);
    }
  }, [generatePending, isInvokingGenerate, aiGenerating, generateError]);

  useEffect(() => {
    if (!subject?.id || !isReportGenerating) return;

    const resolved = resolvePredictionGeneratingStartedAt(analysis, subject.id);
    if (resolved) {
      markPredictionGeneratingStarted(subject.id, resolved);
      return;
    }

    markPredictionGeneratingStarted(subject.id);
  }, [subject?.id, isReportGenerating, analysis?.report_generated_at, analysis?.ai_status]);

  useEffect(() => {
    if (!subject?.id || isReportGenerating) return;
    if (hasActiveGenerationSession) return;
    clearPredictionGeneratingStarted(subject.id);
  }, [subject?.id, isReportGenerating, hasActiveGenerationSession, analysis?.ai_status]);

  useEffect(() => {
    if (!subject?.id) return;

    if (reportReady) {
      const shouldToastReady =
        seenGeneratingRef.current
        || awaitingReport
        || hasPredictionGenerationSession(subject.id);
      endPredictionGenerationSession(subject.id);
      clearPredictionGeneratingStarted(subject.id);
      if (awaitingReport) setAwaitingReport(false);
      if (generatePending) setGeneratePending(false);
      setGenerateError(null);
      if (shouldToastReady) {
        toastPredictionReportOutcome(
          subject.id,
          "ready",
          showToast,
          buildPredictionReportReadyToast(analysis),
        );
      }
      seenGeneratingRef.current = false;
      return;
    }

    if (!hasActiveGenerationSession) return;
    if (isPredictionAiGenerating(analysis)) return;

    if (analysis?.ai_status === "failed") {
      endPredictionGenerationSession(subject.id);
      clearPredictionGeneratingStarted(subject.id);
      setAwaitingReport(false);
      setGeneratePending(false);
      const failureMessage = analysis?.ai_error || "Report generation failed.";
      setGenerateError(failureMessage);
      toastPredictionReportOutcome(
        subject.id,
        "failed",
        showToast,
        buildPredictionReportFailedToast(analysis, failureMessage),
        "error",
      );
      seenGeneratingRef.current = false;
    }
  }, [
    subject?.id,
    reportReady,
    awaitingReport,
    generatePending,
    hasActiveGenerationSession,
    analysis,
    showToast,
  ]);

  function handleGenerate() {
    if (!subject?.id || isReportGenerating || !canGeneratePredictionReport(analysis)) {
      return;
    }
    beginPredictionGenerationSession(subject.id);
    setAwaitingReport(true);
    clearPredictionReportToasts(subject.id);
    clearPredictionGeneratingStarted(subject.id);
    markPredictionGeneratingStarted(subject.id);
    setGenerateError(null);
    seenGeneratingRef.current = true;
    setGeneratePending(true);
    generatePredictionAnalysis({
      subjectId: subject.id,
      schemeIds,
      forceRegenerate:
        isAdmin && isPredictionAiReady(analysis) && !isPredictionReportStale(analysis),
    })
      .unwrap()
      .then((result) => {
        const fresh = result?.analysis ?? null;
        const status = result?.status ?? fresh?.ai_status;

        if (status === "generating" || fresh?.ai_status === "generating") {
          if (fresh?.report_generated_at) {
            const serverMs = new Date(fresh.report_generated_at).getTime();
            if (Number.isFinite(serverMs)) {
              markPredictionGeneratingStarted(subject.id, serverMs);
            }
          }
        }

        if (status === "ready" || isPredictionAiReady(fresh)) {
          setGeneratePending(false);
          setAwaitingReport(false);
          endPredictionGenerationSession(subject.id);
          clearPredictionGeneratingStarted(subject.id);
        } else if (status === "failed" || fresh?.ai_status === "failed") {
          setGeneratePending(false);
          setAwaitingReport(false);
          endPredictionGenerationSession(subject.id);
          clearPredictionGeneratingStarted(subject.id);
        }
        // Tag invalidation from the mutation already schedules one refetch —
        // avoid an extra immediate poll burst.
      })
      .catch((err) => {
        const message = extractPredictionReportErrorMessage(err);
        setGeneratePending(false);
        // Keep polling for server-side completion after client timeouts.
        void refetch();

        if (isDefinitivePredictionGenerateRejection(message)) {
          endPredictionGenerationSession(subject.id);
          clearPredictionGeneratingStarted(subject.id);
          setAwaitingReport(false);
          setGenerateError(message);
          seenGeneratingRef.current = false;
          toastPredictionReportOutcome(
            subject.id,
            "failed",
            showToast,
            buildPredictionReportFailedToast(analysis, message),
            "error",
          );
          return;
        }

        if (isTransientPredictionReportError(message)) {
          setGenerateError(null);
          seenGeneratingRef.current = true;
          setAwaitingReport(true);
          return;
        }

        // Unknown client/network failure — the Edge Function may still finish.
        setGenerateError(null);
        seenGeneratingRef.current = true;
        setAwaitingReport(true);
      });
  }

  return {
    subject,
    analysis: displayAnalysis,
    isAdmin,
    isFetching,
    isLoading,
    isSubjectLoading,
    error: isSubjectLoading ? null : error,
    generateError: generateError || displayAnalysis?.ai_error,
    isReportGenerating,
    isQuerySwitchPending,
    isAnalysisBusy,
    handleGenerate,
    aiReady: isPredictionAiReady(displayAnalysis),
    hasPredictionAccess,
    previewLocked,
    isPaidSubject,
    paymentsEnabled,
    accessLoading,
    pricing,
    isRegenerateAction: isPredictionRegenerateAction(displayAnalysis, { isAdmin }),
    showReportContent,
    showIdleState,
    currentExamLabel: getPredictionCurrentExamLabel(displayAnalysis ?? analysis),
    generatingStartedAt: isReportGenerating
      ? resolvePredictionGeneratingStartedAt(analysis, subject?.id)
      : null,
  };
}
