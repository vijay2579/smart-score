import { Link } from "react-router-dom";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useGetModulePredictedQuestionsQuery, useGetPredictionRetrospectiveAnalysisQuery } from "../../store/contentApi";
import ReportQuestionList from "../report/ReportQuestionList";
import Loader from "../core/Loader";
import AdSenseSlot from "../core/AdSenseSlot";
import StudentStudyNextBar from "../core/StudentStudyNextBar";
import StudentFooter from "../core/StudentFooter";
import { ROUTES } from "../../routes/paths";

export default function PublicPredictionView({ upcoming = false }) {
  const { subject } = useSelectedSubject();
  const modules = useGetModulePredictedQuestionsQuery(subject?.id, { skip: !subject?.id || !upcoming });
  const stats = useGetPredictionRetrospectiveAnalysisQuery({ subjectId: subject?.id, schemeIds: [] }, {
    skip: !subject?.id || upcoming,
  });
  const query = upcoming ? modules : stats;
  const analysis = stats.data;
  const questions = upcoming
    ? (modules.data ?? []).flatMap((group) => group.questions ?? []).slice(0, 40)
    : (analysis?.ranked_prior_questions ?? analysis?.predicted_questions ?? []).slice(0, 40);
  const title = upcoming ? "Upcoming Paper Prediction" : "Previous Paper Prediction";
  return (
    <section className="mx-auto w-full max-w-5xl p-4 sm:p-6" aria-label={title} data-testid="public-prediction-view">
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        {upcoming
          ? "This public shortlist ranks existing questions by past-paper frequency, with up to 8 questions per module and 40 overall. It is not a newly generated AI prediction."
          : "Explore the existing previous-paper analysis. Historical question matches are not a promise of future questions or exam marks."}
      </p>
      {subject && !query.isFetching && !query.error && questions.length > 0 ? (
        <AdSenseSlot
          placement="top"
          slotOrder={1}
          contextKey={`pub-pred:${upcoming ? "up" : "prev"}:${subject.id}`}
        />
      ) : null}
      {!subject ? <p className="mt-6 rounded-xl border bg-white p-5 text-sm">Choose a branch, semester and subject above to view existing academic data.</p> : null}
      {subject && query.isFetching && !query.data ? <div className="flex justify-center py-10"><Loader label="Loading existing academic data…" /></div> : null}
      {subject && query.error ? (
        <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm">
          Couldn&apos;t load this subject&apos;s existing data. <button className="font-semibold underline" onClick={() => query.refetch()}>Try again</button>
        </div>
      ) : null}
      {subject && !query.isFetching && !query.error && !upcoming && analysis ? (
        <div className="my-5 rounded-xl border bg-white p-4 text-sm text-slate-700" data-testid="public-prediction-summary">
          <p className="font-semibold">{subject.full_name || subject.canonical_name}</p>
          <p className="mt-1">{analysis.prior_paper_count ?? 0} prior completed papers available.</p>
          {analysis.latest_paper ? <p>Latest recorded exam: {analysis.latest_paper.session} {analysis.latest_paper.year}.</p> : null}
          {!analysis.eligible ? <p className="mt-2">This analysis needs at least {analysis.required_prior_papers ?? 4} prior papers. No new papers have been processed.</p> : null}
          {analysis.preparedness ? <p className="mt-2">Recorded prior-bank matches: {analysis.preparedness.question_hits ?? 0} of {analysis.preparedness.question_count ?? 0} questions. This is historical coverage, not a predicted student score.</p> : null}
          {analysis.preview ? <p className="mt-2">You are viewing the free question preview. Full paid-subject question access requires an eligible account.</p> : null}
        </div>
      ) : null}
      {questions.length > 0 ? <div className="mt-5" data-testid="public-prediction-questions"><ReportQuestionList questions={questions} showRank hideAppearances /></div> : null}
      {subject && !query.isFetching && !query.error && questions.length === 0 ? <p className="mt-5 rounded-xl border bg-white p-4 text-sm text-slate-600">No existing shortlist is available for this subject yet. You can still browse its recorded questions and papers.</p> : null}
      {subject && !query.isFetching && !query.error ? (
        <>
          <StudentStudyNextBar mode="subject" />
          {questions.length > 0 ? (
            <AdSenseSlot
              placement="bottom"
              slotOrder={3}
              contextKey={`pub-pred-bottom:${upcoming ? "up" : "prev"}:${subject.id}`}
            />
          ) : null}
        </>
      ) : null}
      <p className="mt-6 text-sm text-slate-600">Browsing does not generate a report or use credits. <Link className="font-semibold text-blue-700 underline" to={`${ROUTES.signIn}?next=${encodeURIComponent(upcoming ? ROUTES.predicted : ROUTES.predictionAnalysis)}`}>Sign in for account-based AI report tools</Link>.</p>
      {!upcoming ? <StudentFooter /> : null}
    </section>
  );
}
