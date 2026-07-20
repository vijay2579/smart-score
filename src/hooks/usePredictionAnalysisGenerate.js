import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useSubjectAccess } from "./useSubjectAccess";
import {
  useGeneratePredictionAnalysisMutation,
  useGetPredictionRetrospectiveAnalysisQuery,
} from "../store/contentApi";
import {
  canGeneratePredictionReport,
  hasPredictionPreviewData,
  isPredictionAiGenerating,
  isPredictionAiReady,
  isPredictionPreviewLocked,
  isPredictionRegenerateAction,
  isPredictionReportStale,
} from "../utils/predictionAnalysis";

const AI_POLL_INTERVAL_MS = 4000;

function buildAnalysisQueryKey(subjectId, schemeIds = []) {
  return `${subjectId ?? ""}:${[...schemeIds].sort().join(",")}`;
}

export default function usePredictionAnalysisGenerate() {
  const { profile, session, loading: authLoading } = useAuth();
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

  const aiGenerating = !isQuerySwitchPending && isPredictionAiGenerating(analysis);
  const isReportGenerating = aiGenerating || isInvokingGenerate || generatePending;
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
    }

    queryKeyRef.current = analysisQueryKey;
  }, [analysisQueryKey, subject?.id]);

  useEffect(() => {
    if (!isQuerySwitchPending) return;
    if (isFetching || isLoading) return;
    setIsQuerySwitchPending(false);
  }, [isQuerySwitchPending, isFetching, isLoading]);

  const isSubjectLoading = Boolean(
    subject?.id &&
      (accessLoading || isQuerySwitchPending || isFetching || isLoading),
  );
  const displayAnalysis = isSubjectLoading ? null : analysis;

  const showReportContent =
    Boolean(subject?.id) &&
    !isSubjectLoading &&
    hasPredictionPreviewData(displayAnalysis, { requireAiReport: previewLocked }) &&
    !isAnalysisBusy;
  const showIdleState = Boolean(subject?.id) && !isSubjectLoading && !showReportContent && !isAnalysisBusy;
  const showInlineGenerateIdle = showIdleState && !previewLocked && !error;

  useEffect(() => {
    const nextPoll = subject?.id && aiGenerating ? AI_POLL_INTERVAL_MS : 0;
    setPollMs(nextPoll);
  }, [subject?.id, aiGenerating]);

  useEffect(() => {
    if (aiGenerating) seenGeneratingRef.current = true;
  }, [aiGenerating]);

  useEffect(() => {
    if (!generatePending) return;
    if (isInvokingGenerate || aiGenerating) return;
    if (seenGeneratingRef.current || generateError) {
      setGeneratePending(false);
    }
  }, [generatePending, isInvokingGenerate, aiGenerating, generateError]);

  function handleGenerate() {
    if (!subject?.id || isReportGenerating || !canGeneratePredictionReport(analysis)) {
      return;
    }
    setGenerateError(null);
    seenGeneratingRef.current = false;
    setGeneratePending(true);
    generatePredictionAnalysis({
      subjectId: subject.id,
      schemeIds,
      forceRegenerate:
        isAdmin && isPredictionAiReady(analysis) && !isPredictionReportStale(analysis),
    })
      .unwrap()
      .then(() => refetch())
      .then((result) => {
        const fresh = result.data;
        if (fresh?.ai_status === "generating") {
          seenGeneratingRef.current = true;
        } else if (fresh?.ai_status === "ready" || fresh?.ai_status === "failed") {
          setGeneratePending(false);
        }
      })
      .catch((err) => {
        setGenerateError(err?.data?.error || err?.message || err?.error || "Could not generate AI report.");
        setGeneratePending(false);
        refetch();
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
    showInlineGenerateIdle,
  };
}
