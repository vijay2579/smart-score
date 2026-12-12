import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AppButton from "../components/core/AppButton";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import { useAuth } from "../context/AuthContext";
import {
  useCompareQuestionPaperMutation,
  useGetQuestionPaperComparisonMutation,
  useGetMyQuestionPaperComparisonsQuery,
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
import "../styles/component/CompareQuestionPaperPage.scss";

function getErrorMessage(error) {
  return error?.data?.error || error?.data?.message || error?.message || "Something went wrong. Please try again.";
}

export default function CompareQuestionPaperPage() {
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
  const [searchParams, setSearchParams] = useSearchParams();
  const savedComparisonId = searchParams.get("comparison");
  const [savedReportError, setSavedReportError] = useState("");
  const [selectedReportId, setSelectedReportId] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);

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

  function renderComparisonQuestion(question, index) {
    const matches = question.matchedQuestions ?? [];
    const confidence = question.confidence || "medium";
    const confidenceLabel = confidence.charAt(0).toUpperCase() + confidence.slice(1);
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
          {question.predicted && <span className={`paper-compare__confidence paper-compare__confidence--${confidence}`}>{confidenceLabel} match confidence</span>}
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
            <h4>{question.predicted ? "Related question(s) in your report" : "No close match in your report"}</h4>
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
    if (!savedComparisonId) return undefined;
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
  }, [getQuestionPaperComparison, savedComparisonId]);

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
	await downloadAnnotatedQuestionPaper(selectedFile, comparison.matches ?? []);
  } catch (error) {
	  setDownloadError(error?.message || "Could not prepare the download.");
	} finally {
	  setIsDownloading(false);
	}
  }

  return (
	<PageShell>
	  <main className="paper-compare">
		<header className="paper-compare__hero">
		  <div className="paper-compare__hero-copy">
			<p className="paper-compare__eyebrow">Useful AI insights · Paper match</p>
			<h1 className="paper-compare__title">Did your predictions show up?</h1>
			<p className="paper-compare__lead">
			  Upload a past paper. Gemini reads its questions, compares them with your saved report, and estimates the marks covered by questions you prepared.
			</p>
		  </div>
		  <div className={`paper-compare__credit-card${hasCredits ? "" : " paper-compare__credit-card--empty"}`}>
			<span className="paper-compare__credit-icon" aria-hidden="true">✦</span>
			<div>
			  <strong>{creditsLoading ? "…" : creditsError ? "—" : credits?.balance ?? 0}</strong>
			  <span>search credits</span>
			</div>
			<small>{isAdmin ? "Admin account · no charge" : "1 credit per new comparison"}</small>
		  </div>
		</header>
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
			  <label className="paper-compare__field">
				<span>1. Choose a saved prediction report</span>
				<select
				  value={activeReportId}
				  onChange={(event) => {
					setSelectedReportId(event.target.value);
					setComparison(null);
					setSearchParams({}, { replace: true });
					setErrorMessage("");
				  }}
				  disabled={isComparing}
				>
				  {reports.map((report) => (
					<option key={report.id} value={report.id}>
					  {report.subjectName} · {report.headline || `${report.questionCount} predicted questions`}
					</option>
				  ))}
				</select>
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
				<p className="paper-compare__processing" role="status">
				  AI is reading the paper and checking it against your saved report. This can take a little while.
				</p>
			  )}
			</form>
			)}

			{comparison && (
			  <section className="paper-compare__results" aria-live="polite" aria-label="Question-paper comparison report">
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
					<Link to={`${ROUTES.compareQuestionPaper}?comparison=${comparison.comparisonReportId}`}>
					  {comparison.alreadyAvailable ? "Open saved comparison report" : "Open or share this saved report"}
					</Link>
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
				  <div className="paper-compare__download-area">
					<AppButton type="button" variant="primary" onClick={handleDownload} disabled={isDownloading}>
					  {isDownloading ? "Preparing marked paper…" : "Download polished marked question paper"}
					</AppButton>
					{downloadError && <p className="paper-compare__error" role="alert">{downloadError}</p>}
				  </div>
				)}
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
				<ul className="paper-compare__history-list">
				  {savedComparisons.map((saved) => (
					<li key={saved.id}>
					  <div>
						<strong>{saved.result?.subjectName || "Question-paper comparison"}</strong>
						<span>{saved.result?.reportHeadline || "Predicted Questions"}</span>
						<small>Compared {new Date(saved.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {saved.result?.extractedQuestions?.length ?? 0} questions · {saved.result?.estimatedCoveredMarks ?? 0} predicted marks</small>
					  </div>
					  <Link to={`${ROUTES.compareQuestionPaper}?comparison=${saved.id}`}>View report</Link>
					</li>
				  ))}
				</ul>
			  ) : (
				<p className="paper-compare__history-empty">Your generated comparison reports will appear here.</p>
			  )}
			</section>
		  </>
		)}
	  </main>
	</PageShell>
  );
}
