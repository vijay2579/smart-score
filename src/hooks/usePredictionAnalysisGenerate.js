import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useQuestionFilterSelections } from "../context/QuestionFiltersContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import {
  useGeneratePredictionAnalysisMutation,
  useGetPredictionRetrospectiveAnalysisQuery,
} from "../store/contentApi";
import {
  isPredictionAiGenerating,
  isPredictionAiReady,
  meetsPredictionPaperThreshold,
} from "../utils/predictionAnalysis";

const AI_POLL_INTERVAL_MS = 4000;

function buildAnalysisQueryKey(subjectId, schemeIds = []) {
  return `${subjectId ?? ""}:${[...schemeIds].sort().join(",")}`;
}

export default function usePredictionAnalysisGenerate() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const { subject } = useSelectedSubject();
  const { selectedSchemeIds } = useQuestionFilterSelections();
  const [pollMs, setPollMs] = useState(0);
  const [generateError, setGenerateError] = useState(null);
  const [generatePending, setGeneratePending] = useState(false);
  const [isQuerySwitchPending, setIsQuerySwitchPending] = useState(false);
  const seenGeneratingRef = useRef(false);
  const queryKeyRef = useRef("");

  const analysisQueryKey = useMemo(
    () => buildAnalysisQueryKey(subject?.id, selectedSchemeIds),
    [subject?.id, selectedSchemeIds],
  );

  const {
    data: analysis,
    isFetching,
    isLoading,
    error,
    refetch,
  } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id, pollingInterval: pollMs },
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
    if (!isQuerySwitchPending || isFetching) return;
    setIsQuerySwitchPending(false);
  }, [isQuerySwitchPending, isFetching]);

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
    if (!subject?.id || isReportGenerating || !meetsPredictionPaperThreshold(analysis)) return;
    setGenerateError(null);
    seenGeneratingRef.current = false;
    setGeneratePending(true);
    generatePredictionAnalysis({
      subjectId: subject.id,
      schemeIds: selectedSchemeIds,
      forceRegenerate: isAdmin && isPredictionAiReady(analysis),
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
    analysis,
    isAdmin,
    isFetching,
    isLoading,
    error,
    generateError: generateError || analysis?.ai_error,
    isReportGenerating,
    isQuerySwitchPending,
    isAnalysisBusy,
    handleGenerate,
    aiReady: isPredictionAiReady(analysis),
  };
}
