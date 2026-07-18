import { useEffect, useRef, useState } from "react";
import { useQuestionFilterSelections } from "../context/QuestionFiltersContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import {
  useGeneratePredictionAnalysisMutation,
  useGetPredictionRetrospectiveAnalysisQuery,
} from "../store/contentApi";
import {
  isPredictionAiGenerating,
  isPredictionAiReady,
} from "../utils/predictionAnalysis";

const AI_POLL_INTERVAL_MS = 4000;

export default function usePredictionAnalysisGenerate() {
  const { subject } = useSelectedSubject();
  const { selectedSchemeIds } = useQuestionFilterSelections();
  const [pollMs, setPollMs] = useState(0);
  const [generateError, setGenerateError] = useState(null);
  const [generatePending, setGeneratePending] = useState(false);
  const seenGeneratingRef = useRef(false);

  const { data: analysis, isFetching, error, refetch } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id, pollingInterval: pollMs },
  );

  const [generatePredictionAnalysis, { isLoading: isInvokingGenerate }] =
    useGeneratePredictionAnalysisMutation();

  const aiGenerating = isPredictionAiGenerating(analysis);
  const isReportGenerating = aiGenerating || isInvokingGenerate || generatePending;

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
    if (!subject?.id || isReportGenerating) return;
    setGenerateError(null);
    seenGeneratingRef.current = false;
    setGeneratePending(true);
    generatePredictionAnalysis({
      subjectId: subject.id,
      schemeIds: selectedSchemeIds,
      forceRegenerate: true,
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
    isFetching,
    error,
    generateError: generateError || analysis?.ai_error,
    isReportGenerating,
    handleGenerate,
    aiReady: isPredictionAiReady(analysis),
  };
}
