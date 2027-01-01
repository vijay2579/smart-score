import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import AppButton from "../components/core/AppButton";
import ConfirmDialog from "../components/core/ConfirmDialog";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import SearchableSelect from "../components/core/SearchableSelect";
import { useAuth } from "../context/AuthContext";
import {
  useCompareQuestionPaperMutation,
  useGetQuestionPaperComparisonMutation,
  useGetMyQuestionPaperComparisonsQuery,
  useDeleteQuestionPaperComparisonMutation,
  useGetMySearchCreditsQuery,
  useGetSearchInsightByIdQuery,
  useGetMySearchInsightsQuery,
} from "../store/contentApi";
import { ROUTES } from "../routes/paths";
import {
  downloadAnnotatedQuestionPaper,
  getQuestionPaperPageCount,
  MAX_COMPARISON_PDF_PAGES,
  validateQuestionPaperFile,
} from "../utils/questionPaperComparison";
import { downloadComparisonReport } from "../utils/comparisonReportExport";
import "../styles/component/CompareQuestionPaperPage.scss";

function getErrorMessage(error) {
  return error?.data?.error || error?.data?.message || error?.message || "Something went wrong. Please try again.";
}

function PublicCompareQuestionPaperPage() {
  const location = useLocation();
  const signInPath = `${ROUTES.signIn}?next=${encodeURIComponent(`${location.pathname}${location.search}${location.hash}`)}`;

  return (
    <PageShell>
      <main data-testid="public-comparison-page" className="paper-compare">
        <header className="paper-compare__page-heading">
          <div>
            <p className="paper-compare__eyebrow">Useful AI insight</p>
            <h1>Compare question papers</h1>
            <p>Check an exam paper against your saved predictions.</p>
          </div>
        </header>

        <AdSenseSlot placement="top" slotOrder={1} contextKey="compare-pub-top" />

        <section className="paper-compare__empty" aria-labelledby="comparison-how-title">
          <p className="paper-compare__eyebrow">How this page works</p>
          <h2 id="comparison-how-title">Review a real paper against your own prediction report</h2>
          <p>
            The comparison workflow reads an uploaded PDF or image, checks each independently answerable question against a saved Predicted Questions report, and explains which report questions were matched. It does not predict an exam score.
          </p>
          <ol className="mt-4 grid gap-3 pl-5 text-sm leading-relaxed text-slate-700 marker:font-bold marker:text-blue-700">
            <li><strong>Choose a saved report.</strong> The report supplies the prediction set and subject context.</li>
            <li><strong>Add your paper.</strong> Upload processing is account-protected and accepts the supported PDF and image formats.</li>
            <li><strong>Read the comparison.</strong> Matched and not-predicted questions are shown with the estimated covered marks disclaimer.</li>
          </ol>
        </section>

        <section className="paper-compare__empty" aria-labelledby="comparison-access-title">
          <p className="paper-compare__eyebrow">Protected actions</p>
          <h2 id="comparison-access-title">Sign in when you are ready to compare</h2>
          <p>
            Visitors can read these instructions and explore study views, but this page does not load personal reports or credits, inspect URL comparison history, accept uploads, start processing, or run a comparison until you sign in.
          </p>
          <Link className="paper-compare__link-button" to={signInPath}>
            Sign in to choose a report and upload a paper
          </Link>
        </section>

        <section className="paper-compare__empty" aria-labelledby="comparison-explore-title">
          <p className="paper-compare__eyebrow">Public study views</p>
          <h2 id="comparison-explore-title">Explore before using comparison</h2>
          <p>Browse the existing public study views first, then return here when you have a report to review.</p>
          <nav className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm font-bold" aria-label="Related public study views">
            <Link className="text-blue-700 underline-offset-2 hover:underline" to={ROUTES.syllabusSearch}>Predicted Questions</Link>
            <Link className="text-blue-700 underline-offset-2 hover:underline" to={ROUTES.insights}>Predicted Questions Reports</Link>
          </nav>
        </section>

        <StudentStudyNextBar mode="general" />
        <AdSenseSlot placement="bottom" slotOrder={2} contextKey="compare-pub-bottom" />
      </main>
    </PageShell>
  );
}

function SignedInCompareQuestionPaperPage() {
  const { user } = useAuth();
  const { data: reports = [], isLoading: reportsLoading, error: reportsError } = useGetMySearchInsightsQuery(user?.id, {
	skip: !user?.id,
  });
  const { data: credits, isLoading: creditsLoading, error: creditsError } = useGetMySearchCreditsQuery();
  const {
    data: savedComparisons = [],
    isLoading: savedComparisonsLoading,
    error: savedComparisonsError,
  } = useGetMyQuestionPaperComparisonsQuery(undefined, { skip: !user?.id });
  const [compareQuestionPaper, { isLoading: isComparing }] = useCompareQuestionPaperMutation();
  const [getQuestionPaperComparison, { isLoading: savedReportLoading }] = useGetQuestionPaperComparisonMutation();
  const [deleteQuestionPaperComparison, { isLoading: isDeletingComparison }] = useDeleteQuestionPaperComparisonMutation();
  const [searchParams, setSearchParams] = useSearchParams();
  const savedComparisonId = searchParams.get("comparison");
  const [savedReportError, setSavedReportError] = useState("");
  const [comparisonToDelete, setComparisonToDelete] = useState(null);
  const [deleteComparisonError, setDeleteComparisonError] = useState("");
  const [selectedReportId, setSelectedReportId] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [comparison, setComparison] = useState(null);
  const comparisonReportRef = useRef(null);
  const [pendingSavedExportId, setPendingSavedExportId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [exportError, setExportError] = useState("");
  const [exportingFormat, setExportingFormat] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [compareElapsedSeconds, setCompareElapsedSeconds] = useState(0);
  const [comparisonStartedAt, setComparisonStartedAt] = useState(null);

  useEffect(() => {
    if (!isComparing || !comparisonStartedAt) return undefined;
    const timerId = window.setInterval(() => {
      setCompareElapsedSeconds(Math.floor((Date.now() - comparisonStartedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [isComparing, comparisonStartedAt]);

  const selectedReport = reports.find((report) => report.id === selectedReportId) ?? reports[0] ?? null;
  const activeReportId = selectedReport?.id ?? "";
  const comparisonReportId = comparison?.reportId || activeReportId;
  const { data: reportDetails } = useGetSearchInsightByIdQuery(
    { userId: user?.id, reportId: comparisonReportId },
    { skip: !user?.id || !comparisonReportId },
  );
  const reportQuestionNumbers = new Map(
    (reportDetails?.questions ?? []).slice(0, 40).map((item, index) => [String(item.id), index + 1]),
  );
  const hasQuestions = Number(selectedReport?.questionCount) > 0;
  const hasCredits = Number(credits?.balance) > 0;
  const isAdmin = Boolean(credits?.isAdmin);
  const comparisonQuestions = comparison?.extractedQuestions ?? [];
  const predictedQuestions = comparisonQuestions.filter((question) => question.predicted);
  const notPredictedQuestions = comparisonQuestions.filter((question) => !question.predicted);
  const matchedQuestionCount = predictedQuestions.length;
  const unmatchedQuestionCount = notPredictedQuestions.length;
  const remainingSeconds = Math.max(180 - compareElapsedSeconds, 0);
  const timerSeconds = remainingSeconds > 0 ? remainingSeconds : compareElapsedSeconds;
  const timerDisplay = `${String(Math.floor(timerSeconds / 60)).padStart(2, "0")}:${String(timerSeconds % 60).padStart(2, "0")}`;
  const timerLabel = remainingSeconds > 0 ? "remaining" : "elapsed";
  const progressPercent = Math.min((compareElapsedSeconds / 180) * 100, 100);

  function renderComparisonQuestion(question, index) {
    const matches = question.matchedQuestions ?? [];
    const confidence = question.confidence || "medium";
    const parentLabel = question.parentQuestionLabel || question.paperQuestionLabel || `Question ${index + 1}`;
    const paperLabel = question.paperQuestionLabel || [parentLabel, question.subQuestionLabel].filter(Boolean).join(" ");

    return (
      <li className={`paper-compare__comparison-card${question.predicted ? " paper-compare__comparison-card--matched" : ""}`} key={`${question.pageNumber}-${paperLabel}-${index}`}>
        <div className="paper-compare__comparison-card-heading">
          <div>
            <span className="paper-compare__question-index">{question.subQuestionLabel ? `SUBQUESTION · ${parentLabel}` : `PAPER QUESTION ${index + 1}`}</span>
            <h3>{question.subQuestionLabel ? `${paperLabel}` : paperLabel}</h3>
          </div>
          <span className={`paper-compare__status${question.predicted ? " paper-compare__status--matched" : " paper-compare__status--unmatched"}`}>
            {question.predicted ? "Predicted" : "Not predicted"}
          </span>
        </div>
        <div className="paper-compare__question-meta">
          <span>Page {question.pageNumber}</span>
        </div>
        <div className="paper-compare__comparison-grid">
          <section className="paper-compare__question-panel paper-compare__question-panel--paper">
            <h4>Question in the uploaded paper</h4>
            {question.parentQuestionText && (
              <div className="paper-compare__question-context">
                <strong>Shared question context</strong>
                <p>{question.parentQuestionText}</p>
              </div>
            )}
            <div className="paper-compare__question-line">
              <span className="paper-compare__question-line-label">{paperLabel}</span>
              <p>{question.questionText}</p>
              <strong>{question.paperMarks} marks</strong>
            </div>
          </section>
          <div className="paper-compare__comparison-connector" aria-hidden="true">{question.predicted ? "matches" : "compared with"}<span>→</span></div>
          <section className={`paper-compare__question-panel${question.predicted ? " paper-compare__question-panel--prediction" : " paper-compare__question-panel--empty"}`}>
            {!question.predicted && <h4>No close match in your report</h4>}
            {matches.length > 0 ? (
              <ul className="paper-compare__predicted-list">
                {matches.map((item) => {
                  const questionNumber = item.questionNumber || reportQuestionNumbers.get(String(item.id));
                  return (
                    <li key={item.id}>
                      {questionNumber && (
                        <div className="paper-compare__predicted-number" aria-label={`Predicted question ${questionNumber} of 40 in your report`}>
                          <span>Predicted question number</span>
                          <strong>{questionNumber}<small> / 40</small></strong>
                          <span>in your report</span>
                        </div>
                      )}
                      {item.topic && <span className="paper-compare__topic">{item.topic}</span>}
                      <p>{item.preview}</p>
                      {item.marks > 0 && <small>Report question: {item.marks} marks</small>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p>{question.reason || "The report did not contain a sufficiently similar predicted question. Review this topic separately."}</p>
            )}
          </section>
        </div>
        {question.reason && question.predicted && <p className="paper-compare__match-reason"><strong>Why it matched:</strong> {question.reason}</p>}
        {question.predicted && confidence === "low" && <p className="paper-compare__low-confidence">This is a tentative match. Check the two question descriptions carefully before relying on it.</p>}
      </li>
    );
  }

  useEffect(() => {
    if (!savedComparisonId || comparison?.comparisonReportId === savedComparisonId) return undefined;
    let isCurrent = true;
    getQuestionPaperComparison({ reportId: savedComparisonId })
      .unwrap()
      .then((savedReport) => {
        if (isCurrent) {
          setSavedReportError("");
          setComparison(savedReport);
        }
      })
      .catch((error) => {
        if (isCurrent) setSavedReportError(getErrorMessage(error));
      });
    return () => {
      isCurrent = false;
    };
  }, [comparison?.comparisonReportId, getQuestionPaperComparison, savedComparisonId]);

  async function handleDeleteComparison() {
	if (!comparisonToDelete) return;
	try {
	  await deleteQuestionPaperComparison({ reportId: comparisonToDelete.id }).unwrap();
	  if (savedComparisonId === comparisonToDelete.id) {
		setSearchParams({}, { replace: true });
	  }
	  if (comparison?.comparisonReportId === comparisonToDelete.id) {
		setComparison(null);
	  }
	  setDeleteComparisonError("");
	  setComparisonToDelete(null);
	} catch (deleteError) {
	  setDeleteComparisonError(getErrorMessage(deleteError));
	  setComparisonToDelete(null);
	}
  }

  function handleFileChange(event) {
	const file = event.target.files?.[0] ?? null;
	event.target.value = "";
	setSelectedFile(file);
	setComparison(null);
	setSearchParams({}, { replace: true });
	setErrorMessage(file ? validateQuestionPaperFile(file) || "" : "");
	setDownloadError("");
  }

  async function handleCompare(event) {
	event.preventDefault();
	const fileError = selectedFile ? validateQuestionPaperFile(selectedFile) : "Choose a PDF or image of a question paper.";
	if (fileError) {
	  setErrorMessage(fileError);
	  return;
	}
	if (!activeReportId) {
	  setErrorMessage("Choose a saved Predicted Questions report first.");
	  return;
	}

	setErrorMessage("");
	setDownloadError("");
	setComparison(null);
	try {
	  if (selectedFile.type === "application/pdf") {
		const pageCount = await getQuestionPaperPageCount(selectedFile);
		if (pageCount < 1) throw new Error("This PDF does not contain any readable pages.");
		if (pageCount > MAX_COMPARISON_PDF_PAGES) {
		  throw new Error(`This PDF has ${pageCount} pages. Upload a paper with ${MAX_COMPARISON_PDF_PAGES} pages or fewer.`);
		}
	  }
	  setCompareElapsedSeconds(0);
	  setComparisonStartedAt(Date.now());
	  const result = await compareQuestionPaper({ reportId: activeReportId, file: selectedFile }).unwrap();
	  setComparison(result);
	  if (result.alreadyAvailable && result.comparisonReportId) {
		setSearchParams({ comparison: result.comparisonReportId }, { replace: true });
	  }
	} catch (error) {
	  setErrorMessage(getErrorMessage(error));
	}
  }

  async function handleDownload() {
  if (!selectedFile || !comparison) return;
  setIsDownloading(true);
  setDownloadError("");
  try {
	await downloadAnnotatedQuestionPaper(
	  selectedFile,
	  comparison.matches ?? [],
	  Number(comparison.estimatedCoveredMarks) || 0,
	);
  } catch (error) {
	  setDownloadError(error?.message || "Could not prepare the download.");
  } finally {
	  setIsDownloading(false);
  }
  }

  async function handleExportReport(format) {
  if (!comparison) return;
  setExportingFormat(format);
  setExportError("");
  try {
	const reportName = [comparison.subjectName, comparison.reportHeadline || "comparison-report"]
	  .filter(Boolean)
	  .join("-")
	  .replace(/[^a-z0-9-_]+/gi, "-")
	  .replace(/^-+|-+$/g, "") || "question-paper-comparison";
	await downloadComparisonReport(comparisonReportRef.current, format, reportName);
  } catch (error) {
	  setExportError(error?.message || "Could not prepare the comparison report export.");
  } finally {
	  setExportingFormat("");
  }
  }

  useEffect(() => {
  if (!pendingSavedExportId || comparison?.comparisonReportId !== pendingSavedExportId) return undefined;
  let isCurrent = true;
  const exportSavedReport = async () => {
	await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
	if (!isCurrent) return;
	try {
	  const reportName = [comparison.subjectName, comparison.reportHeadline || "comparison-report"]
		.filter(Boolean)
		.join("-")
		.replace(/[^a-z0-9-_]+/gi, "-")
		.replace(/^-+|-+$/g, "") || "question-paper-comparison";
	  await downloadComparisonReport(comparisonReportRef.current, "pdf", reportName);
	} catch (error) {
	  if (isCurrent) setExportError(error?.message || "Could not prepare the comparison report PDF.");
	} finally {
	  if (isCurrent) {
		setExportingFormat("");
		setPendingSavedExportId("");
	  }
	}
  };
  exportSavedReport();
  return () => {
	isCurrent = false;
  };
  }, [comparison, pendingSavedExportId]);

  function handleExportSavedReport(saved) {
  if (!saved.result || !Array.isArray(saved.result.extractedQuestions)) {
	setExportError("This saved report is incomplete and cannot be downloaded.");
	return;
  }
  setExportError("");
  setExportingFormat(saved.id);
  setComparison({
	...saved.result,
	comparisonReportId: saved.id,
	alreadyAvailable: true,
  });
  setSearchParams({ comparison: saved.id }, { replace: true });
  setPendingSavedExportId(saved.id);
  }

  return (
	<PageShell>
	  <main className="paper-compare">
		<header className="paper-compare__page-heading">
		  <div>
			<h1>Compare question papers</h1>
			<p>Check an exam paper against your saved predictions.</p>
		  </div>
		  <div className={`paper-compare__credit-pill${hasCredits ? "" : " paper-compare__credit-pill--empty"}`}>
			<strong>{creditsLoading ? "…" : creditsError ? "—" : credits?.balance ?? 0}</strong>
			<span>credits</span>
				<small>{isAdmin ? "No charge" : "1 per new comparison"}</small>
			  </div>
			</header>
			<AdSenseSlot placement="top" slotOrder={1} contextKey="compare-top" />
			{creditsError && <p className="paper-compare__error" role="alert">Couldn’t load your credit balance. Refresh before comparing.</p>}

			{reportsLoading && <Loader label="Loading your saved reports…" size="md" />}
		{savedReportLoading && <Loader label="Loading the saved comparison…" size="md" />}
		{reportsError && <p className="paper-compare__error">Couldn’t load your reports. Please refresh and try again.</p>}
		{savedComparisonId && savedReportError && <p className="paper-compare__error" role="alert">{savedReportError}</p>}
		{savedComparisonsError && <p className="paper-compare__error" role="alert">Couldn’t load your saved comparison reports.</p>}

		{!reportsLoading && !reportsError && reports.length === 0 && !savedComparisonId && !comparison && (
		  <section className="paper-compare__empty">
			<h2>Generate a report before comparing</h2>
			<p>
			  First, open Predicted Questions and copy and paste the entire syllabus for your subject to generate a report. You can return here to compare an exam paper with its predicted questions.
			</p>
			<Link to={ROUTES.syllabusSearch} className="paper-compare__link-button">
			  Generate a report from the full syllabus
			</Link>
		  </section>
		)}

		{!reportsLoading && (reports.length > 0 || savedComparisonId || comparison || savedComparisons.length > 0 || savedComparisonsLoading) && (
		  <>
			{reports.length > 0 && (
			<form className="paper-compare__form" onSubmit={handleCompare}>
			  <div className="paper-compare__form-heading">
				<span className="paper-compare__step">01 / SET UP</span>
				<h2>Start a new comparison</h2>
				<p>Choose the prediction report to check, then upload the paper you want to review.</p>
			  </div>
				  <label className="paper-compare__field">
					<span>Choose a saved prediction report</span>
					<SearchableSelect
					  displayValue={
						selectedReport
						  ? `${selectedReport.subjectName?.trim() || selectedReport.subject_name?.trim() || "Subject name unavailable"} · ${Number(selectedReport.questionCount) || 0} predicted questions`
						  : ""
					  }
					  onChange={(option) => {
						if (!option?.id) return;
						setSelectedReportId(option.id);
						setComparison(null);
						setSearchParams({}, { replace: true });
						setErrorMessage("");
					  }}
					  options={reports}
					  getOptionKey={(report) => report.id}
					  getOptionLabel={(report) =>
						`${report.subjectName?.trim() || report.subject_name?.trim() || "Subject name unavailable"} · ${Number(report.questionCount) || 0} predicted questions`
					  }
					  placeholder="Search saved reports…"
					  disabled={isComparing}
					  selectionAsPlaceholder
					  clearable={false}
					  emptyListMessage="No matching reports."
					/>
					{selectedReport?.createdAt && (
				  <small className="paper-compare__report-date">
					Generated {new Date(selectedReport.createdAt).toLocaleString("en-IN", {
					  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
					})}
				  </small>
				)}
			  </label>

			  {!hasQuestions && (
				<p className="paper-compare__notice">
				  This report has no saved questions to compare. Generate a new report by pasting the entire syllabus.
				</p>
			  )}

			  <label className="paper-compare__upload">
				<span className="paper-compare__upload-title">2. Add the question paper</span>
				<span className="paper-compare__upload-hint">PDF, JPG, PNG, or WebP · up to 5 MB; PDFs up to 8 pages</span>
				<input
				  type="file"
				  accept="application/pdf,image/jpeg,image/png,image/webp"
				  onChange={handleFileChange}
				  disabled={isComparing || !hasQuestions}
				/>
				{selectedFile && <span className="paper-compare__filename">{selectedFile.name}</span>}
			  </label>

			  {!isAdmin && !hasCredits && !creditsLoading && !creditsError && (
				<p className="paper-compare__notice">
				  No search credits left. You can still check for a saved result; a new comparison costs 1 credit. <Link to={ROUTES.subscriptions}>Get more credits</Link>.
				</p>
			  )}
			  {!isAdmin && hasCredits && <p className="paper-compare__credit-hint">A successful new comparison costs 1 credit. If this exact paper already has a saved report, you’ll be shown that result without being charged.</p>}
			  {errorMessage && <p className="paper-compare__error" role="alert">{errorMessage}</p>}
			  <AppButton type="submit" variant="primary" disabled={isComparing || !hasQuestions || !selectedFile}>
				{isComparing ? "Reading and comparing…" : "Read paper & compare · 1 credit"}
			  </AppButton>
			  {isComparing && (
				<div className="paper-compare__processing" role="status" aria-live="polite" aria-busy="true">
				  <span className="paper-compare__processing-spinner" aria-hidden="true" />
				  <div className="paper-compare__processing-copy">
					<strong>{remainingSeconds > 0 ? "Carefully comparing your paper…" : "Final checks are taking a little longer…"}</strong>
					<p>AI is extracting each page, matching questions against your report, and verifying the results. This thorough review usually takes 2–3 minutes.</p>
					<div className="paper-compare__timer-row">
					  <span>{remainingSeconds > 0 ? "Time remaining" : "Time elapsed"}</span>
					  <strong aria-label={`${Math.floor(timerSeconds / 60)} minutes ${timerSeconds % 60} seconds ${timerLabel}`}>{timerDisplay}</strong>
					</div>
					<div className="paper-compare__timer-track" role="progressbar" aria-label="Estimated comparison progress" aria-valuemin={0} aria-valuemax={180} aria-valuenow={Math.min(compareElapsedSeconds, 180)}>
					  <span style={{ width: `${progressPercent}%` }} />
					</div>
				  </div>
				</div>
			  )}
			</form>
			)}

			{comparison && (
			  <section ref={comparisonReportRef} className="paper-compare__results" aria-live="polite" aria-label="Question-paper comparison report">
				<div className="paper-compare__result-heading">
				  <div>
					<p className="paper-compare__eyebrow">Your comparison report</p>
					<h2>{comparison.subjectName} · {comparison.reportHeadline || "Predicted Questions"}</h2>
				  </div>
				  <div className="paper-compare__mark-summary">
					<strong>{comparison.estimatedCoveredMarks}</strong>
					<span>estimated marks covered by predicted questions</span>
				  </div>
				</div>
				<p className="paper-compare__disclaimer">
				  This is an estimate of marks attached to paper questions matching your report—not a guaranteed exam score. Actual marks depend on the questions, your answers, and marking.
				</p>
				<div className={`paper-compare__saved-notice${comparison.alreadyAvailable ? " paper-compare__saved-notice--existing" : ""}`} role="status">
				  <div>
					<strong>{comparison.alreadyAvailable ? "A saved result for this paper is already available" : "Your comparison is saved for 30 days"}</strong>
					<p>{comparison.alreadyAvailable
					  ? "You can view this result without spending a credit. A new AI comparison search costs 1 credit."
					  : "This result is saved for 30 days. Each new comparison search costs 1 credit; if a result for the same paper already exists, you can reuse it without a charge."}</p>
				  </div>
				  {comparison.comparisonReportId && (
					<div className="paper-compare__saved-actions" data-comparison-export-ignore>
					  <Link to={`${ROUTES.compareQuestionPaper}?comparison=${comparison.comparisonReportId}`}>
						{comparison.alreadyAvailable ? "View report" : "View / share report"}
					  </Link>
					  <button
						className="paper-compare__download-report-inline"
						type="button"
						onClick={() => handleExportReport("pdf")}
						disabled={Boolean(exportingFormat)}
					  >
						{exportingFormat === "pdf" ? "Preparing PDF…" : "Download report"}
					  </button>
					  <button type="button" onClick={() => setComparisonToDelete({ id: comparison.comparisonReportId, result: comparison })}>
						Remove report
					  </button>
					</div>
				  )}
				</div>

				{comparisonQuestions.length === 0 ? (
				  <p className="paper-compare__notice">No readable questions were detected. Try a clearer scan or image.</p>
				) : (
				  <>
					<div className="paper-compare__overview" aria-label="Comparison summary">
					  <div className="paper-compare__overview-stat paper-compare__overview-stat--matched">
						<strong>{matchedQuestionCount}</strong>
						<span>predicted questions or subquestions found</span>
					  </div>
					  <div className="paper-compare__overview-stat">
						<strong>{unmatchedQuestionCount}</strong>
						<span>questions or subquestions not predicted</span>
					  </div>
					  <div className="paper-compare__overview-explainer">
						<strong>How to read this</strong>
						<span>Every independently answerable subquestion is listed separately. Shared question context is shown with each part. Predicted items appear in the green section; other items are listed separately for revision.</span>
					  </div>
					</div>
					<section className="paper-compare__question-group paper-compare__question-group--predicted" aria-labelledby="paper-compare-predicted-title">
					  <header className="paper-compare__question-group-heading">
						<div>
						  <span>Matched to your report</span>
						  <h3 id="paper-compare-predicted-title">Predicted questions</h3>
						</div>
						<strong>{predictedQuestions.length}</strong>
					  </header>
					  {predictedQuestions.length > 0 ? (
						<ol className="paper-compare__match-list">
						  {predictedQuestions.map(renderComparisonQuestion)}
						</ol>
					  ) : (
						<p className="paper-compare__group-empty">No question or subquestion in this paper closely matched the selected prediction report.</p>
					  )}
					</section>
					<section className="paper-compare__question-group paper-compare__question-group--unpredicted" aria-labelledby="paper-compare-unpredicted-title">
					  <header className="paper-compare__question-group-heading">
						<div>
						  <span>Not found in your report</span>
						  <h3 id="paper-compare-unpredicted-title">Not predicted questions</h3>
						</div>
						<strong>{notPredictedQuestions.length}</strong>
					  </header>
					  {notPredictedQuestions.length > 0 ? (
						<ol className="paper-compare__match-list">
						  {notPredictedQuestions.map(renderComparisonQuestion)}
						</ol>
					  ) : (
						<p className="paper-compare__group-empty">All extracted questions or subquestions found a match in your prediction report.</p>
					  )}
					</section>
				  </>
				)}

				{selectedFile && (
				  <div className="paper-compare__download-area" data-comparison-export-ignore>
					<AppButton type="button" variant="primary" onClick={handleDownload} disabled={isDownloading}>
					  {isDownloading ? "Preparing marked paper…" : `Download predicted paper · ${comparison.estimatedCoveredMarks} marks covered`}
					</AppButton>
					{downloadError && <p className="paper-compare__error" role="alert">{downloadError}</p>}
				  </div>
				)}
				<div className="paper-compare__export-actions" data-comparison-export-ignore>
				  <strong>Download the full comparison report</strong>
				  <AppButton type="button" variant="outline" onClick={() => handleExportReport("image")} disabled={Boolean(exportingFormat)}>
					{exportingFormat === "image" ? "Preparing screenshot…" : "Download full-page screenshot (PNG)"}
				  </AppButton>
				  <AppButton type="button" variant="outline" onClick={() => handleExportReport("pdf")} disabled={Boolean(exportingFormat)}>
					{exportingFormat === "pdf" ? "Preparing PDF…" : "Download as PDF"}
				  </AppButton>
				  {exportError && <p className="paper-compare__error" role="alert">{exportError}</p>}
				</div>
			  </section>
			)}
			<section className="paper-compare__history" aria-labelledby="paper-compare-history-title">
			  <div className="paper-compare__history-heading">
				<div>
				  <p className="paper-compare__eyebrow">Saved for 30 days</p>
				  <h2 id="paper-compare-history-title">Your comparison reports</h2>
				</div>
				<span>{savedComparisons.length}</span>
			  </div>
			  {savedComparisonsLoading ? (
				<Loader label="Loading saved comparison reports…" size="sm" />
			  ) : savedComparisons.length > 0 ? (
				<>
				  {exportError && <p className="paper-compare__error" role="alert">{exportError}</p>}
				  {deleteComparisonError && <p className="paper-compare__error" role="alert">{deleteComparisonError}</p>}
				  <ul className="paper-compare__history-list">
				  {savedComparisons.map((saved) => (
					<li key={saved.id}>
					  <div>
						<strong>{saved.result?.subjectName || "Question-paper comparison"}</strong>
						<span>{saved.result?.reportHeadline || "Predicted Questions"}</span>
						<small>Compared {new Date(saved.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {saved.result?.extractedQuestions?.length ?? 0} questions · {saved.result?.estimatedCoveredMarks ?? 0} predicted marks</small>
					  </div>
					  <div className="paper-compare__history-actions paper-compare__saved-actions">
						<Link to={`${ROUTES.compareQuestionPaper}?comparison=${saved.id}`}>View / share report</Link>
						<button
						  className="paper-compare__download-report-inline"
						  type="button"
						  onClick={() => handleExportSavedReport(saved)}
						  disabled={Boolean(exportingFormat)}
						>
						  {exportingFormat === saved.id ? "Preparing PDF…" : "Download report"}
						</button>
						<button type="button" onClick={() => setComparisonToDelete(saved)} aria-label={`Remove ${saved.result?.subjectName || "question-paper comparison"} report`}>
						  Remove report
						</button>
					  </div>
					</li>
				  ))}
				  </ul>
				</>
			  ) : (
					<p className="paper-compare__history-empty">Your generated comparison reports will appear here.</p>
				  )}
				</section>
			  </>
			)}
			<StudentStudyNextBar mode="auto" />
			<AdSenseSlot placement="bottom" slotOrder={2} contextKey="compare-bottom" />
				  {comparisonToDelete && (
					<ConfirmDialog
						  title="Remove this comparison report?"
					  message="This permanently removes the saved comparison. You can compare the paper again later."
					  confirmLabel="Remove report"
					  danger
					  loading={isDeletingComparison}
					  onCancel={() => setComparisonToDelete(null)}
					  onConfirm={handleDeleteComparison}
					/>
				  )}
				</main>
			  </PageShell>
			);
		  }

export default function CompareQuestionPaperPage() {
  const { user } = useAuth();
  return user ? <SignedInCompareQuestionPaperPage /> : <PublicCompareQuestionPaperPage />;
}
