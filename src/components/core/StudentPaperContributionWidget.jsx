import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import {
  useContributeQuestionPaperMutation,
  useGetContributionAvailablePapersQuery,
  useGetContributionBranchesQuery,
  useGetContributionProgramsQuery,
  useGetContributionSemestersQuery,
  useGetContributionSubjectsQuery,
  useGetContributionUniversitiesQuery,
  useGetPaperContributionSettingsQuery,
} from "../../store/contentApi";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import SearchableSelect from "./SearchableSelect";
import "../../styles/core/StudentPaperContribution.scss";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const EMPTY_SELECTION = { universityId: "", programId: "", branchId: "", semester: "", subjectId: "" };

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

  useEffect(() => {
    const onOpenUpload = () => setOpen(true);
    window.addEventListener("smart-score:open-paper-upload", onOpenUpload);
    return () => window.removeEventListener("smart-score:open-paper-upload", onOpenUpload);
  }, []);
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
  const programs = useMemo(() => programData ?? [], [programData]);
  const branches = useMemo(() => branchData ?? [], [branchData]);
  const semesters = useMemo(() => semesterData ?? [], [semesterData]);
  const subjects = useMemo(() => subjectData ?? [], [subjectData]);
  const isCustomSubject = selection.subjectId === "__custom__";
  const selectedSubject = useMemo(() => subjects.find((subject) => subject.id === selection.subjectId), [subjects, selection.subjectId]);
  const yearSemesters = [Number(selection.semester) * 2 - 1, Number(selection.semester) * 2].filter((semester) => semester <= 10);
  const profileSemester = Number(profile?.current_sem);
  // The scheme is no longer chosen here: the server reads it from the
  // subject code printed on the paper. Prefer the newest active scheme
  // (2025, then 2022) when listing papers and picking the alias.
  const schemeYear = (alias) => Number(String(alias?.scheme?.year_start ?? alias?.scheme?.name ?? "").match(/\d{4}/)?.[0] ?? 0);
  const matchingAliases = (selectedSubject?.subject_alias ?? [])
    .filter((alias) => alias.scheme && schemeYear(alias) >= 2021 && yearSemesters.includes(Number(alias.semester)))
    .sort((a, b) => Number(Boolean(b.scheme?.is_active)) - Number(Boolean(a.scheme?.is_active)) || schemeYear(b) - schemeYear(a));
  const selectedSemester = matchingAliases.some((alias) => Number(alias.semester) === profileSemester)
    ? profileSemester
    : Number(matchingAliases[0]?.semester) || (yearSemesters.includes(profileSemester) ? profileSemester : yearSemesters[0]);
  const selectedAlias = matchingAliases.find((alias) => Number(alias.semester) === selectedSemester);
  const selectedSubjectName = isCustomSubject ? "" : selectedSubject?.full_name || selectedSubject?.canonical_name || "";
  const fallbackSchemeId = matchingAliases[0]?.scheme?.id ?? "";
  const customPaperContext = selection.subjectId && fallbackSchemeId && selectedSemester && selectedSubjectName && !selectedAlias
    ? { branchId: selection.branchId, schemeId: fallbackSchemeId, semester: selectedSemester, customSubjectName: selectedSubjectName }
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
	function onOpenRequest() {
	  setOpen(true);
	}
	window.addEventListener("smartscore:open-paper-upload", onOpenRequest);
	return () => window.removeEventListener("smartscore:open-paper-upload", onOpenRequest);
  }, []);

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
    return { ...current, programId: desired.id, branchId: "", semester: "", subjectId: "" };
	});
	}, [programs, profile?.program_id]);

  useEffect(() => {
	if (!branches.length) return;
	setSelection((current) => current.branchId && branches.some((branch) => branch.id === current.branchId)
	  ? current
    : { ...current, branchId: "", semester: "", subjectId: "" });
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
    : { ...current, subjectId: "" });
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
    universityId: ["programId", "branchId", "semester", "subjectId"],
    programId: ["branchId", "semester", "subjectId"],
    branchId: ["semester", "subjectId"],
    semester: ["subjectId"],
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
    if ((!isCustomSubject && !selectedSubjectName) || !selectedSemester) {
      setUploadState({ status: "error", message: "Choose a year and subject before selecting a paper.", file: null, requestId: "" });
	  return;
	}

	const requestId = crypto.randomUUID();
	setUploadState({ status: "processing", message: "Checking whether this paper is already available…", file, requestId });
	try {
	  const result = await contribute({
      file, subjectAliasId: selectedAlias?.id ?? "__custom__",
      branchId: selection.branchId, semester: selectedSemester,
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
    if (!uploadState.file || (!isCustomSubject && !selectedSubjectName) || !selectedSemester) return;
	setUploadState((current) => ({ ...current, status: "processing", message: "Checking whether this paper is already available…" }));
	try {
	  const result = await contribute({
      file: uploadState.file, subjectAliasId: selectedAlias?.id ?? "__custom__",
      branchId: selection.branchId, semester: selectedSemester,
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
    <p>Select the academic details and a PDF. The scheme is read from the subject code printed on the paper (2022 and 2025 schemes are accepted). Papers that need a closer look are reviewed by an admin before credits are added.</p>
			  <p className="student-contribution__reward">Earn {settings.creditsPerPaper} credit{settings.creditsPerPaper === 1 ? "" : "s"} when your paper is accepted. Papers needing admin review earn credits after approval.</p>
			</div>
			<div className="student-contribution__body">
    {(universitiesError || programsError || branchesError || semestersError || subjectsError) && <p className="student-contribution__error" role="alert">Couldn’t load the academic catalog. Please close and reopen this form, or try again later.</p>}
				  <div className="student-contribution__fields">
					<label>University<SearchableSelect displayValue={universities.find((item) => item.id === selection.universityId)?.name ?? ""} onChange={(option) => updateSelection("universityId", option?.id ?? "")} options={universities} getOptionKey={(item) => item.id} getOptionLabel={(item) => item.name} placeholder="Search universities…" disabled={false} selectionAsPlaceholder className="student-contribution__select" /></label>
					<label>Program<SearchableSelect displayValue={programs.find((item) => item.id === selection.programId)?.name ?? ""} onChange={(option) => updateSelection("programId", option?.id ?? "")} options={programs} getOptionKey={(item) => item.id} getOptionLabel={(item) => item.name} placeholder="Search programs…" disabled={!selection.universityId} selectionAsPlaceholder className="student-contribution__select" /></label>
					<label>Branch<SearchableSelect displayValue={branches.find((item) => item.id === selection.branchId)?.name ?? ""} onChange={(option) => updateSelection("branchId", option?.id ?? "")} options={branches} getOptionKey={(item) => item.id} getOptionLabel={(item) => item.name} placeholder="Search branches…" disabled={!selection.programId} selectionAsPlaceholder className="student-contribution__select" /></label>
					<label>Year<SearchableSelect displayValue={selection.semester ? `Year ${selection.semester} (Semesters ${Number(selection.semester) * 2 - 1} & ${Number(selection.semester) * 2})` : ""} onChange={(option) => updateSelection("semester", option?.value ?? "")} options={semesters.map((item) => ({ value: String(item), label: `Year ${item} (Semesters ${item * 2 - 1} & ${item * 2})` }))} getOptionKey={(item) => item.value} getOptionLabel={(item) => item.label} placeholder="Select year…" disabled={!selection.branchId} selectionAsPlaceholder className="student-contribution__select" /></label>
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
			  </div>
			  {hasAvailablePaperContext && (
				<div className="student-contribution__available">
          <strong>Available papers for {selectedSubjectName}</strong>
				  {papersLoading ? <p>Loading available papers…</p> : papersError ? <p className="student-contribution__error">Couldn’t load available papers. Please try changing the selection.</p> : availablePapers.length ? (
					<ul>{availablePapers.slice(0, 6).map((paper) => <li key={paper.id}>{paper.year} {paper.session} {paper.exam_variant ? `· ${paper.exam_variant}` : ""}</li>)}</ul>
				  ) : <p>No papers are available for this selection yet. You can upload the first one.</p>}
				</div>
			  )}
			  <div className="student-contribution__file-row">
        <label className={`student-contribution__file-button ${((!isCustomSubject && !selectedSubjectName) || !selectedSemester || isLoading) ? "is-disabled" : ""}`}>
				  {isLoading ? <Spinner /> : <UploadIcon />}
				  <span>{uploadState.file ? "Choose a different PDF" : "Choose PDF to upload"}</span>
          <input type="file" accept="application/pdf,.pdf" onChange={handleFileChange} disabled={(!isCustomSubject && !selectedSubjectName) || !selectedSemester || isLoading} />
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
