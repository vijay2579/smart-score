import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppButton from "../core/AppButton";
import PageShell from "../core/PageShell";
import AdSenseSlot from "../core/AdSenseSlot";
import StudentStudyNextBar from "../core/StudentStudyNextBar";
import StudentFooter from "../core/StudentFooter";
import { useAuth } from "../../context/AuthContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { ROUTES, UNIT_SEARCH_TITLE } from "../../routes/paths";
import {
  useGetSyllabusReportSettingsQuery,
  usePublicSyllabusSearchMutation,
} from "../../store/contentApi";
import { normalizeSyllabusQueryText } from "../../utils/formatSyllabusQueryText";
import {
  clearSyllabusSearchDraft,
  readSyllabusSearchDraft,
  saveSyllabusSearchDraft,
} from "../../utils/syllabusSearchDraft";
import { SYLLABUS_REPORT_LIMITS, validateSyllabusSearchInput } from "../../lib/syllabusReportAccess";
import VtuSyllabusPicker from "./VtuSyllabusPicker";
import { cutAtBoundary } from "../../utils/vtuSyllabusText";
import "../../styles/component/SyllabusSearchPage.scss";

function errorText(error) {
  return error?.data?.message || error?.data?.error || error?.message || error?.error || "Couldn’t search the syllabus. Please try again.";
}

function QuestionRow({ question, index }) {
  return (
    <li
      data-testid="syllabus-preview-question"
      data-question-id={question.id}
      className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700" aria-hidden="true">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-relaxed text-slate-900">{question.question_text}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-500">
            {question.topic_name ? <span className="rounded-full bg-slate-100 px-2 py-0.5">{question.topic_name}</span> : null}
            {question.marks != null ? <span className="rounded-full bg-slate-100 px-2 py-0.5">{question.marks} marks</span> : null}
          </div>
        </div>
      </div>
    </li>
  );
}

function GroupedQuestions({ questions }) {
  const groups = useMemo(() => {
    const map = new Map();
    questions.forEach((question) => {
      const unit = Number(question.unit_number) || 0;
      if (!map.has(unit)) map.set(unit, []);
      map.get(unit).push(question);
    });
    return Array.from(map.entries()).sort(([a], [b]) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0) || a - b);
  }, [questions]);

  return (
    <div className="space-y-4">
      {groups.map(([unit, items]) => (
        <section key={unit} aria-labelledby={`syllabus-module-${unit}`}>
          <h3 id={`syllabus-module-${unit}`} className="mb-2 text-xs font-extrabold uppercase tracking-wide text-indigo-700">
            {unit ? `Module ${unit}` : "Other topics"}
          </h3>
          <ol className="space-y-2" role="list">
            {items.map((question, index) => <QuestionRow key={question.id} question={question} index={index} />)}
          </ol>
        </section>
      ))}
    </div>
  );
}

export default function PublicSyllabusSearch({ onOpenPaid }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    subject,
    branchId,
    programId,
    universityId,
    semester,
    selectionReady,
    setBranchId,
    setProgramId,
    setUniversityId,
    setSemester,
    setSubject,
  } = useSelectedSubject();
  const { isLoading: settingsLoading, isError: settingsError, refetch: refetchSettings } = useGetSyllabusReportSettingsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [search, searchState] = usePublicSyllabusSearchMutation();
  const { reset: resetSearch } = searchState;
  const [draft] = useState(() => readSyllabusSearchDraft());
  const [text, setText] = useState(() => draft?.text ?? "");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [localError, setLocalError] = useState("");
  const draftAppliedRef = useRef(false);
  const resumeConsumedRef = useRef(false);
  const resultScopeRef = useRef(`${user?.id ?? "visitor"}:${subject?.id ?? "none"}`);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (!draft || draftAppliedRef.current) return;
    // Guest hydration must complete before applying a draft. An account with
    // no profile branch can still safely restore the tab-local, server-checked
    // subject because public read-only browsing does not require a profile.
    if (!selectionReady && !user?.id) return;
    draftAppliedRef.current = true;
    if (draft.branchId) setBranchId(draft.branchId);
    if (draft.programId) setProgramId(draft.programId);
    if (draft.universityId) setUniversityId(draft.universityId);
    if (draft.semester) setSemester(draft.semester);
    if (draft.subject && draft.subject.id !== subject?.id) {
      setSubject({ id: draft.subject.id, canonical_name: draft.subject.label, full_name: draft.subject.label, semester: draft.semester });
    }
  }, [draft, selectionReady, setBranchId, setProgramId, setSemester, setSubject, setUniversityId, subject?.id, user?.id]);

  useEffect(() => {
    const scope = `${user?.id ?? "visitor"}:${subject?.id ?? "none"}`;
    if (resultScopeRef.current === scope) return;
    resultScopeRef.current = scope;
    // RTK Query recreates reset when its request changes. That is not a new
    // subject: resetting on each reset-identity change discards the response.
    resetSearch();
  }, [resetSearch, subject?.id, user?.id]);

  const runSearch = useCallback(async (input = text, inputSubject = subject) => {
    setLocalError("");
    const validation = validateSyllabusSearchInput({ subjectId: inputSubject?.id, text: input });
    if (!validation.ok) {
      setLocalError(validation.message);
      return false;
    }
    try {
      await search(validation.value).unwrap();
      return true;
    } catch {
      return false;
    }
  }, [search, subject, text]);

  useEffect(() => {
    if (!draft?.resumeSearch || !draft.subject || !subject?.id || subject.id !== draft.subject.id || searchState.isLoading || resumeConsumedRef.current) return;
    resumeConsumedRef.current = true;
    runSearch(draft.text, subject).then((ok) => {
      if (ok) clearSyllabusSearchDraft();
    });
  }, [draft, runSearch, searchState.isLoading, subject]);

  function currentDraft(resumeSearch = false) {
    return {
      text,
      branchId,
      programId,
      universityId,
      semester,
      subject: subject ? { id: subject.id, label: subject.full_name || subject.canonical_name || "Selected subject" } : null,
      resumeSearch,
      returnPath: ROUTES.syllabusSearch,
    };
  }

  function goToSignIn(resumeSearch = false) {
    saveSyllabusSearchDraft(currentDraft(resumeSearch));
    navigate(`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.syllabusSearch)}`);
  }

  function handleSubmit(event) {
    event.preventDefault();
    runSearch();
  }

  function handlePaste(event) {
    const pasted = event.clipboardData?.getData("text");
    if (!pasted) return;
    event.preventDefault();
    const textarea = event.currentTarget;
    const next = normalizeSyllabusQueryText(`${text.slice(0, textarea.selectionStart)}${pasted}${text.slice(textarea.selectionEnd)}`)
      .slice(0, SYLLABUS_REPORT_LIMITS.maxTextLength);
    setText(next);
    window.requestAnimationFrame(() => textarea.setSelectionRange(next.length, next.length));
  }

  const result = searchState.data;
  const signedIn = Boolean(user?.id);
  const showCta = Boolean(result?.previewLocked && result.totalQuestions > result.returnedQuestions);
  const countLabel = result?.totalQuestions === 1 ? "question" : "questions";
  const canSubmit = Boolean(subject?.id && text.trim() && !searchState.isLoading && !settingsLoading && !settingsError);

  return (
    <PageShell className="syllabus-search-page">
      <form className="page-with-action-footer syllabus-search-page__form" onSubmit={handleSubmit} data-testid="public-syllabus-search">
        <div className="page-with-action-footer__scroll syllabus-search-page__scroll">
          <div className="syllabus-search">
            <h1 className="syllabus-search__title">{UNIT_SEARCH_TITLE}</h1>
            <p className="mb-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm leading-relaxed text-blue-900">
              Search the selected subject’s existing question bank without login. This is a read-only keyword match; it does not create an AI report or spend credits.
            </p>
            <div className="syllabus-search__tip" role="note">
              <span className="syllabus-search__tip-badge">Public search</span>
              <p className="syllabus-search__tip-text">Paste the full unit, units, module, or modules from the official syllabus for better keyword matches.</p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <label className="syllabus-search__label" htmlFor="syllabus-paste">Syllabus content</label>
              {subject ? <button type="button" aria-label="Load VTU syllabus" onClick={() => setPickerOpen(true)} className="vtu-syllabus-trigger">Load VTU syllabus</button> : null}
            </div>
            {!selectionReady ? <p className="py-4 text-sm text-slate-500" role="status">Loading subject choices…</p> : null}
            {selectionReady && !subject ? <p className="py-3 text-sm text-slate-600" role="status">Choose a subject from the picker above to search its question bank.</p> : null}
            <textarea
              ref={textareaRef}
              id="syllabus-paste"
              value={text}
              onChange={(event) => setText(event.target.value.slice(0, SYLLABUS_REPORT_LIMITS.maxTextLength))}
              onPaste={handlePaste}
              rows={7}
              maxLength={SYLLABUS_REPORT_LIMITS.maxTextLength}
              placeholder="Paste topics and subtopics from your official syllabus…"
              className="syllabus-search__textarea"
              aria-describedby="syllabus-search-meta"
            />
            <div id="syllabus-search-meta" className="syllabus-search__meta">
              <span>{text.length.toLocaleString()} / {SYLLABUS_REPORT_LIMITS.maxTextLength.toLocaleString()}</span>
              <span>Keyword matching only · no saved report</span>
            </div>
          </div>

          {settingsLoading ? <p className="mt-4 rounded-xl bg-slate-100 p-3 text-sm text-slate-600" role="status">Loading report access policy…</p> : null}
          {settingsError ? <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert"><p>Couldn’t load the report access policy.</p><button type="button" className="mt-2 font-bold underline" onClick={() => refetchSettings()}>Try again</button></div> : null}
          {localError ? <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{localError}</p> : null}
          {searchState.isLoading ? <div className="syllabus-search__progress mt-4" role="status"><span className="syllabus-search__spinner" aria-hidden="true" /><p className="syllabus-search__progress-status">Searching past-paper questions…</p></div> : null}
          {searchState.isError ? <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert"><p>{errorText(searchState.error)}</p><button type="button" className="mt-2 font-bold underline" onClick={() => runSearch()}>Retry search</button></div> : null}

          {result ? (
            <section className="mt-4" data-testid="syllabus-preview-results" aria-live="polite">
              <div className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3 text-sm text-slate-700">
                <p className="font-bold text-slate-900">{result.totalQuestions ? `${result.totalQuestions} matching ${countLabel}` : "No matching questions"}</p>
                <p className="mt-1">Public results use bounded keyword matching and are not saved as an AI report.</p>
                {result.subscriptionRequired ? <p className="mt-2 font-semibold text-amber-800">{result.message || "A subject subscription is required to view the full available syllabus report."}</p> : null}
              </div>
              {result.questions.length > 0 ? <GroupedQuestions questions={result.questions} /> : <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{result.message || "No questions matched this syllabus for the selected subject."}</p>}
              {showCta ? (
                <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-center" data-testid="syllabus-preview-signin">
                  <p className="text-sm font-bold text-indigo-950">Sign in to view all {result.totalQuestions} questions</p>
                  <p className="mt-1 text-xs leading-relaxed text-indigo-800">Your syllabus and subject will be restored, and the same read-only search will resume. No credits are used.</p>
                  <AppButton type="button" className="mt-3" onClick={() => goToSignIn(true)}>Sign in to view all {result.totalQuestions} questions</AppButton>
                </div>
              ) : null}
            </section>
          ) : null}
          <StudentStudyNextBar mode="auto" />
          {result && result.questions.length > 0 ? (
            <AdSenseSlot
              placement="bottom"
              slotOrder={2}
              contextKey={`pub-syllabus-bottom:${subject?.id || "none"}:res`}
            />
          ) : null}
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-600" aria-labelledby="syllabus-guide-heading">
            <h2 id="syllabus-guide-heading" className="text-base font-bold text-slate-900">
              How VTU Syllabus Question Matching Works
            </h2>
            <p className="mt-2">
              Paste any module or full unit from your VTU 2022 or 2025 scheme syllabus (or click <strong>Load VTU syllabus</strong> after selecting a subject) to find past university exam questions that cover those exact topics. Results are grouped module-wise with marks and topic tags so you can prioritise recurring exam concepts.
            </p>
          </section>
          <StudentFooter />
        </div>
        <div className="page-action-footer syllabus-search-page__footer">
          <AppButton type="submit" fullWidth disabled={!canSubmit} className="syllabus-search-page__submit" data-testid="syllabus-preview-search-button">{searchState.isLoading ? "Searching…" : "Find matching questions"}</AppButton>
          <div className="mt-2 text-center">
            {signedIn ? <button type="button" className="text-xs font-bold text-indigo-700 underline-offset-2 hover:underline" onClick={() => { saveSyllabusSearchDraft(currentDraft(false)); onOpenPaid?.(); }}>Open the separate saved AI report generator</button> : <button type="button" className="text-xs font-bold text-indigo-700 underline-offset-2 hover:underline" onClick={() => goToSignIn(false)}>Sign in to generate an AI report</button>}
          </div>
        </div>
      </form>
      {pickerOpen && subject ? <VtuSyllabusPicker subject={subject} onClose={() => setPickerOpen(false)} onPick={(picked, mode) => { setText((current) => cutAtBoundary(mode === "append" && current.trim() ? `${current.trim()}\n\n${picked}` : picked, SYLLABUS_REPORT_LIMITS.maxTextLength)); setPickerOpen(false); }} /> : null}
    </PageShell>
  );
}
