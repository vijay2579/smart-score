import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import {
  useContributeQuestionPaperMutation,
  useGetContributionAvailablePapersQuery,
  useGetContributionBranchesQuery,
  useGetContributionProgramsQuery,
  useGetContributionSemestersQuery,
  useGetContributionSubjectsQuery,
  useGetContributionSchemesQuery,
  useGetContributionUniversitiesQuery,
  useGetPaperContributionSettingsQuery,
} from "../../store/contentApi";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import SearchableSelect from "./SearchableSelect";
import "../../styles/core/StudentPaperContribution.scss";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const EMPTY_SELECTION = { universityId: "", programId: "", branchId: "", semester: "", subjectId: "", schemeId: "" };

function UploadIcon({ className = "" }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" /></svg>;
}

function Spinner() {
  return <span className="student-contribution__spinner" aria-hidden="true" />;
}

function isPdf(file) {
  return file && (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
}

export default function StudentPaperContributionWidget() {
  const { profile } = useAuth();
  const { donationButtonEnabled } = usePaywallSettings();
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState(EMPTY_SELECTION);
  const [uploadState, setUploadState] = useState({ status: "idle", message: "", file: null, requestId: "" });
  const [contribute, { isLoading }] = useContributeQuestionPaperMutation();
  const { data: settings } = useGetPaperContributionSettingsQuery();
  const { data: universities = [], isError: universitiesError } = useGetContributionUniversitiesQuery(undefined, { skip: !open });
  const { currentData: programData, isError: programsError } = useGetContributionProgramsQuery(selection.universityId, { skip: !open || !selection.universityId });
  const { currentData: branchData, isError: branchesError } = useGetContributionBranchesQuery(selection.programId, { skip: !open || !selection.programId });
  const { currentData: semesterData, isError: semestersError } = useGetContributionSemestersQuery(
	{ branchId: selection.branchId, programId: selection.programId },
	{ skip: !open || !selection.branchId || !selection.programId },
  );
  const { currentData: subjectData, isError: subjectsError } = useGetContributionSubjectsQuery(
	{ branchId: selection.branchId, programId: selection.programId, semesterYear: selection.semester },
	{ skip: !open || !selection.branchId || !selection.programId || !selection.semester },
  );
  const { currentData: schemeData, isError: schemesError } = useGetContributionSchemesQuery(selection.programId, { skip: !open || !selection.programId });
  const programs = useMemo(() => programData ?? [], [programData]);
  const branches = useMemo(() => branchData ?? [], [branchData]);
  const semesters = useMemo(() => semesterData ?? [], [semesterData]);
  const subjects = useMemo(() => subjectData ?? [], [subjectData]);
  const schemes = useMemo(() => schemeData ?? [], [schemeData]);
  const isCustomSubject = selection.subjectId === "__custom__";
  const selectedSubject = useMemo(() => subjects.find((subject) => subject.id === selection.subjectId), [subjects, selection.subjectId]);
  const yearSemesters = [Number(selection.semester) * 2 - 1, Number(selection.semester) * 2].filter((semester) => semester <= 10);
  const profileSemester = Number(profile?.current_sem);
  const matchingAliases = selectedSubject?.subject_alias?.filter((alias) =>
    alias.scheme?.id === selection.schemeId && yearSemesters.includes(Number(alias.semester))) ?? [];
  const selectedSemester = matchingAliases.some((alias) => Number(alias.semester) === profileSemester)
    ? profileSemester
    : Number(matchingAliases[0]?.semester) || (yearSemesters.includes(profileSemester) ? profileSemester : yearSemesters[0]);
  const selectedAlias = matchingAliases.find((alias) => Number(alias.semester) === selectedSemester);
  const selectedSubjectName = isCustomSubject ? "" : selectedSubject?.full_name || selectedSubject?.canonical_name || "";
  const customPaperContext = selection.subjectId && selection.schemeId && selectedSemester && selectedSubjectName && !selectedAlias
    ? { branchId: selection.branchId, schemeId: selection.schemeId, semester: selectedSemester, customSubjectName: selectedSubjectName }
    : null;
  const hasAvailablePaperContext = Boolean(selectedAlias?.id || customPaperContext);
  const subjectDisplayValue = isCustomSubject ? "Other (not listed)" : selectedSubject?.full_name || selectedSubject?.canonical_name || "";
  const subjectOptions = useCallback(async (search) => {
	const query = search.trim().toLocaleLowerCase();
	const matches = subjects.filter((subject) => `${subject.full_name ?? ""} ${subject.canonical_name ?? ""}`.toLocaleLowerCase().includes(query));
	return [...matches, { id: "__custom__", full_name: "Other (not listed)" }];
  }, [subjects]);
  const { currentData: availablePaperData, isLoading: papersLoading, isError: papersError } = useGetContributionAvailablePapersQuery(
	selectedAlias?.id ?? customPaperContext,
	{ skip: !open || !hasAvailablePaperContext },
  );
  const availablePapers = availablePaperData ?? [];

  useEffect(() => {
	if (!open) return;
	setSelection((current) => ({
	  ...current,
	  universityId: current.universityId || profile?.university_id || "",
	  programId: current.programId || profile?.program_id || "",
	  branchId: current.branchId || profile?.branch_id || "",
	  semester: current.semester || (profile?.current_sem ? String(Math.ceil(Number(profile.current_sem) / 2)) : ""),
	}));
  }, [open, profile]);

  useEffect(() => {
	if (!universities.length) return;
	setSelection((current) => current.universityId ? current : { ...current, universityId: universities[0].id });
  }, [universities]);

  useEffect(() => {
	if (!programs.length) return;
	setSelection((current) => {
	  // The student's own program always wins; B.E. is only a fallback.
	  const own = programs.find((program) => program.id === profile?.program_id);
	  const preferred = programs.find((program) => /\bBE\b|B\.E\./i.test(`${program.code ?? ""} ${program.name ?? ""}`));
	  const desired = own ?? preferred ?? programs[0];
	  if (current.programId === desired.id) return current;
	  return { ...current, programId: desired.id, branchId: "", semester: "", subjectId: "", schemeId: "" };
	});
	}, [programs, profile?.program_id]);

  useEffect(() => {
	if (!branches.length) return;
	setSelection((current) => current.branchId && branches.some((branch) => branch.id === current.branchId)
	  ? current
	  : { ...current, branchId: "", semester: "", subjectId: "", schemeId: "" });
  }, [branches]);

  useEffect(() => {
	if (!semesters.length || (selection.semester && semesters.includes(Number(selection.semester)))) return;
	const preferredYear = profile?.current_sem ? Math.ceil(Number(profile.current_sem) / 2) : null;
	const preferred = semesters.includes(preferredYear) ? String(preferredYear) : String(semesters[0]);
	setSelection((current) => ({ ...current, semester: preferred }));
  }, [semesters, selection.semester, profile?.current_sem]);

  useEffect(() => {
	if (!subjects.length) return;
	setSelection((current) => current.subjectId === "__custom__" || (current.subjectId && subjects.some((subject) => subject.id === current.subjectId))
	  ? current
	  : { ...current, subjectId: "", schemeId: "" });
  }, [subjects]);

  useEffect(() => {
	if (!open) return undefined;
	function onKeyDown(event) {
	  if (event.key === "Escape" && !isLoading) setOpen(false);
	}
	window.addEventListener("keydown", onKeyDown);
	return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isLoading]);

  function updateSelection(key, value) {
	const clear = {
	  universityId: ["programId", "branchId", "semester", "subjectId", "schemeId"],
	  programId: ["branchId", "semester", "subjectId", "schemeId"],
	  branchId: ["semester", "subjectId", "schemeId"],
	  semester: ["subjectId", "schemeId"],
	  subjectId: ["schemeId"],
	}[key] ?? [];
	setSelection((current) => {
		const next = { ...current, [key]: value };
		clear.forEach((name) => { next[name] = ""; });
		return next;
	});
	setUploadState({ status: "idle", message: "", file: null, requestId: "" });
  }

  async function handleFileChange(event) {
	const file = event.target.files?.[0];
	event.target.value = "";
	if (!file) return;
	if (!isPdf(file)) {
	  setUploadState({ status: "error", message: "Choose a PDF file.", file: null, requestId: "" });
	  return;
	}
	if (file.size === 0 || file.size > MAX_FILE_BYTES) {
	  setUploadState({ status: "error", message: "PDF files must be between 1 byte and 25 MB.", file: null, requestId: "" });
	  return;
	}
	const selectedSchemeId = selection.schemeId;
	if ((!isCustomSubject && !selectedSubjectName) || !selectedSchemeId || !selectedSemester) {
	  setUploadState({ status: "error", message: "Choose a subject, year, and scheme before selecting a paper.", file: null, requestId: "" });
	  return;
	}

	const requestId = crypto.randomUUID();
	setUploadState({ status: "processing", message: "Checking whether this paper is already available…", file, requestId });
	try {
	  const result = await contribute({
		file, subjectAliasId: selectedAlias?.id ?? "__custom__",
		branchId: selection.branchId, schemeId: selectedSchemeId, semester: selectedSemester,
		customSubjectName: selectedAlias ? "" : selectedSubjectName, requestId,
	  }).unwrap();
	  if (result.status === "duplicate") {
		setUploadState({ status: "duplicate", message: result.message || "This paper is already available. No credits were added.", file, requestId });
	  } else if (result.status === "pending") {
		setUploadState({ status: "pending", message: "Paper submitted for admin review. Credits will be added if it is approved.", file, requestId });
	  } else if (result.status === "accepted") {
		const message = result.replay
		  ? "This paper was already accepted. Your previous credit reward remains applied."
		  : `Paper accepted. ${result.creditsAwarded} credit${result.creditsAwarded === 1 ? "" : "s"} added to your account.`;
		setUploadState({ status: "success", message, file, requestId });
	  } else {
		setUploadState({ status: "error", message: result.message || "The paper could not be accepted.", file, requestId });
	  }
	} catch (error) {
	  const responseMessage = error?.data?.error || error?.data?.message || error?.message;
	  setUploadState({ status: "error", message: responseMessage || "Upload failed. Please try again.", file, requestId });
	}
  }

  async function retryUpload() {
	const selectedSchemeId = selection.schemeId;
	if (!uploadState.file || (!isCustomSubject && !selectedSubjectName) || !selectedSchemeId || !selectedSemester) return;
	setUploadState((current) => ({ ...current, status: "processing", message: "Checking whether this paper is already available…" }));
	try {
	  const result = await contribute({
		file: uploadState.file, subjectAliasId: selectedAlias?.id ?? "__custom__",
		branchId: selection.branchId, schemeId: selectedSchemeId, semester: selectedSemester,
		customSubjectName: selectedAlias ? "" : selectedSubjectName, requestId: uploadState.requestId,
	  }).unwrap();
	  const acceptedMessage = result.replay
		? "This paper was already accepted. Your previous credit reward remains applied."
		: `Paper accepted. ${result.creditsAwarded} credit${result.creditsAwarded === 1 ? "" : "s"} added to your account.`;
	  const message = result.status === "pending"
		? "Paper submitted for admin review. Credits will be added if it is approved."
		: result.message || (result.status === "accepted" ? acceptedMessage : "This paper is already available. No credits were added.");
	  setUploadState({ status: result.status === "accepted" ? "success" : result.status, message, file: uploadState.file, requestId: uploadState.requestId });
	} catch (error) {
	  setUploadState((current) => ({ ...current, status: "error", message: error?.data?.error || error?.data?.message || error?.message || "Upload failed. Please try again." }));
	}
  }

  if (!profile || profile.is_admin || !settings?.enabled) return null;

  const buttonBottom = donationButtonEnabled ? "5.15rem" : "1.25rem";
  return (
	<>
	  <button
		type="button"
		className="student-contribution__trigger"
		style={{ bottom: `max(${buttonBottom}, env(safe-area-inset-bottom))` }}
		onClick={() => setOpen(true)}
		disabled={isLoading}
		aria-label={isLoading ? "Paper upload in progress" : "Upload a question paper"}
		aria-haspopup="dialog"
	  >
		{isLoading ? <Spinner /> : <UploadIcon />}
		<span>{isLoading ? "Checking paper…" : "Upload paper"}</span>
	  </button>
	  {open && (
		<div className="student-contribution__backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !isLoading) setOpen(false); }}>
		  <section className="student-contribution__dialog" role="dialog" aria-modal="true" aria-labelledby="student-contribution-title">
			<button type="button" className="student-contribution__close" onClick={() => setOpen(false)} disabled={isLoading} aria-label="Close upload dialog">×</button>
			{uploadState.status === "error" && (
			  <div className="student-contribution__status student-contribution__status--error student-contribution__top-error" role="alert">
				<span>{uploadState.message}</span>
				{uploadState.file && <button type="button" onClick={retryUpload} disabled={isLoading}>Try again</button>}
				<button type="button" className="student-contribution__dismiss-error" onClick={() => setUploadState({ status: "idle", message: "", file: uploadState.file, requestId: uploadState.requestId })} aria-label="Dismiss error">×</button>
			  </div>
			)}
			<div className="student-contribution__header">
			  <div className="student-contribution__icon"><UploadIcon /></div>
			  <span className="student-contribution__eyebrow">Contribute to the paper archive</span>
			  <h2 id="student-contribution-title">Upload a question paper</h2>
			  <p>Select the academic details and a PDF. If the selected subject is not linked to that scheme, an admin will review it before it can be approved for processing.</p>
			  <p className="student-contribution__reward">Earn {settings.creditsPerPaper} credit{settings.creditsPerPaper === 1 ? "" : "s"} when your paper is accepted. Papers needing admin review earn credits after approval.</p>
			</div>
			<div className="student-contribution__body">
			  {(universitiesError || programsError || branchesError || semestersError || subjectsError || schemesError) && <p className="student-contribution__error" role="alert">Couldn’t load the academic catalog. Please close and reopen this form, or try again later.</p>}
			  <div className="student-contribution__fields">
				<label>University<select value={selection.universityId} onChange={(event) => updateSelection("universityId", event.target.value)}><option value="">Select university</option>{universities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
				<label>Program<select value={selection.programId} onChange={(event) => updateSelection("programId", event.target.value)} disabled={!selection.universityId}><option value="">Select program</option>{programs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
				<label>Branch<select value={selection.branchId} onChange={(event) => updateSelection("branchId", event.target.value)} disabled={!selection.programId}><option value="">Select branch</option>{branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
				<label>Year<select value={selection.semester} onChange={(event) => updateSelection("semester", event.target.value)} disabled={!selection.branchId}><option value="">Select year</option>{semesters.map((item) => <option key={item} value={item}>Year {item} (Semesters {item * 2 - 1} &amp; {item * 2})</option>)}</select></label>
				<label className="student-contribution__searchable-field">Subject<SearchableSelect
							  displayValue={subjectDisplayValue}
					onChange={(option) => {
					  updateSelection("subjectId", option?.id ?? "");
					}}
					fetchOptions={subjectOptions}
					getOptionKey={(option) => option.id}
					getOptionLabel={(option) => option.id === "__custom__" ? option.full_name : (option.full_name || option.canonical_name)}
					placeholder={subjects.length ? "Search subjects…" : "No subjects for this year"}
					disabled={!selection.semester}
					selectionAsPlaceholder
					emptyListMessage="No matching subjects. Choose Other (not listed) to enter it."
					menuClassName="student-contribution__search-menu"
				/></label>
				<label>Scheme<select value={selection.schemeId} onChange={(event) => updateSelection("schemeId", event.target.value)} disabled={!selection.subjectId}><option value="">Select scheme</option>{schemes.map((scheme) => <option key={scheme.id} value={scheme.id}>{scheme.name}</option>)}</select></label>
			  </div>
			  {hasAvailablePaperContext && (
				<div className="student-contribution__available">
				  <strong>Available papers for {selectedSubjectName} and selected scheme</strong>
				  {papersLoading ? <p>Loading available papers…</p> : papersError ? <p className="student-contribution__error">Couldn’t load available papers. Please try changing the selection.</p> : availablePapers.length ? (
					<ul>{availablePapers.slice(0, 6).map((paper) => <li key={paper.id}>{paper.year} {paper.session} {paper.exam_variant ? `· ${paper.exam_variant}` : ""}</li>)}</ul>
				  ) : <p>No papers are available for this selection yet. You can upload the first one.</p>}
				</div>
			  )}
			  <div className="student-contribution__file-row">
				<label className={`student-contribution__file-button ${((!isCustomSubject && !selectedSubjectName) || !selection.schemeId || !selectedSemester || isLoading) ? "is-disabled" : ""}`}>
				  {isLoading ? <Spinner /> : <UploadIcon />}
				  <span>{uploadState.file ? "Choose a different PDF" : "Choose PDF to upload"}</span>
				  <input type="file" accept="application/pdf,.pdf" onChange={handleFileChange} disabled={(!isCustomSubject && !selectedSubjectName) || !selection.schemeId || !selectedSemester || isLoading} />
				</label>
				<small>PDF only · Up to 25 MB · Processing starts automatically</small>
			  </div>
			  {uploadState.file && <p className="student-contribution__filename">Selected: {uploadState.file.name}</p>}
			  {uploadState.status !== "idle" && uploadState.status !== "error" && (
				<div className={`student-contribution__status student-contribution__status--${uploadState.status}`} role="status" aria-live="polite">
				  {uploadState.status === "processing" && <Spinner />}
				  <span>{uploadState.message}</span>
				</div>
			  )}
			</div>
		  </section>
		</div>
	  )}
	</>
  );
}
