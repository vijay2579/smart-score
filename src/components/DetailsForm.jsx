import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../utils/supabase";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { ROUTES } from "../routes/paths";
import Loader from "./core/Loader";
import SearchableSelect from "./core/SearchableSelect";
import { BANNER_ERROR, BANNER_WARNING, BTN_PRIMARY, FORM_INPUT, FORM_LABEL } from "../styles/ui";
import "../styles/component/DetailsForm.scss";

const SEMESTERS = Array.from({ length: 8 }, (_, i) => i + 1);

function collegeLabel(college) {
  return college?.canonical_name ?? "";
}

function collegeDescription(college) {
  return [college.short_name, college.city, college.kea_code ? `KEA ${college.kea_code}` : null]
    .filter(Boolean)
    .join(" • ");
}

// Client-side search over an already-loaded catalog list (university/
// program/branch are small, bounded lists, unlike the nationwide
// college table, so there's no need to hit the network per keystroke).
function filterByQuery(list, query, fields) {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) =>
    fields.some((field) => String(item[field] ?? "").toLowerCase().includes(q)),
  );
}

const SEMESTER_OPTIONS = SEMESTERS.map((sem) => ({ value: sem, label: `Semester ${sem}` }));

// A persistent, revisitable "My details" page — collects onboarding
// info the first time (University -> Program -> Branch cascade,
// matching the FK hierarchy, plus Semester/Phone) and doubles as an
// editable profile page afterwards (First/Last name, College).
export default function DetailsForm() {
  const navigate = useNavigate();
  const { profile, saveStudentDetails, error, clearError } = useAuth();
  const { showToast } = useToast();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [collegeId, setCollegeId] = useState("");
  const [collegeDisplay, setCollegeDisplay] = useState("");
  const [collegeFocused, setCollegeFocused] = useState(false);

  const [universities, setUniversities] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [branches, setBranches] = useState([]);

  const [universityId, setUniversityId] = useState("");
  const [universityDisplay, setUniversityDisplay] = useState("");
  const [programId, setProgramId] = useState("");
  const [programDisplay, setProgramDisplay] = useState("");
  const [branchId, setBranchId] = useState("");
  const [branchDisplay, setBranchDisplay] = useState("");
  const [currentSem, setCurrentSem] = useState("");
  const [phone, setPhone] = useState("");

  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");

  // Pre-fill the form from the existing profile exactly once (so the
  // page works both for first-time onboarding and later edits) without
  // clobbering in-progress typing if `profile` is later replaced by a
  // fresh object after a save.
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current || !profile) return;
    initializedRef.current = true;

    setFirstName(profile.first_name ?? "");
    setLastName(profile.last_name ?? "");
    setCollegeId(profile.college_id ?? "");
    setCollegeDisplay(collegeLabel(profile.college));
    setUniversityId(profile.university_id ?? "");
    setUniversityDisplay(profile.university?.name ?? "");
    setProgramId(profile.program_id ?? "");
    setProgramDisplay(profile.program?.name ?? "");
    setBranchId(profile.branch_id ?? "");
    setBranchDisplay(profile.branch?.name ?? "");
    setCurrentSem(profile.current_sem ? String(profile.current_sem) : "");
    setPhone(profile.phone ?? "");
  }, [profile]);

  useEffect(() => {
    let mounted = true;

    async function loadUniversities() {
      const { data, error: fetchError } = await supabase
        .from("university")
        .select("id, name, short_name")
        .eq("is_active", true)
        .order("name");

      if (!mounted) return;
      if (fetchError) {
        setLocalError(fetchError.message);
      } else {
        setUniversities(data ?? []);
      }
      setLoadingCatalog(false);
    }

    loadUniversities();
    return () => {
      mounted = false;
    };
  }, []);

  // Colleges are searched on demand (rather than loaded upfront) since
  // the nationwide engineering_colleges catalog can be very large.
  const fetchColleges = useCallback(async (query) => {
    let request = supabase
      .from("engineering_colleges")
      .select("id, canonical_name, short_name, city, kea_code")
      .order("canonical_name")
      .limit(20);

    const trimmed = query.trim();
    if (trimmed) {
      const escaped = trimmed.replace(/[%_,]/g, "\\$&");
      request = request.or(
        `canonical_name.ilike.%${escaped}%,short_name.ilike.%${escaped}%,city.ilike.%${escaped}%,kea_code.ilike.%${escaped}%`,
      );
    }

    const { data, error: fetchError } = await request;
    if (fetchError) {
      setLocalError(fetchError.message);
      return [];
    }
    return data ?? [];
  }, []);

  const fetchUniversityOptions = useCallback(
    async (query) => filterByQuery(universities, query, ["name", "short_name"]),
    [universities],
  );

  const fetchProgramOptions = useCallback(
    async (query) => filterByQuery(programs, query, ["name", "code"]),
    [programs],
  );

  const fetchBranchOptions = useCallback(
    async (query) => filterByQuery(branches, query, ["name", "code"]),
    [branches],
  );

  const fetchSemesterOptions = useCallback(
    async (query) => filterByQuery(SEMESTER_OPTIONS, query, ["label"]),
    [],
  );

  function handleUniversityChange(university) {
    setUniversityId(university?.id ?? "");
    setUniversityDisplay(university?.name ?? "");
    setProgramId("");
    setProgramDisplay("");
    setPrograms([]);
    setBranchId("");
    setBranchDisplay("");
    setBranches([]);
  }

  function handleProgramChange(program) {
    setProgramId(program?.id ?? "");
    setProgramDisplay(program?.name ?? "");
    setBranchId("");
    setBranchDisplay("");
    setBranches([]);
  }

  function handleBranchChange(branch) {
    setBranchId(branch?.id ?? "");
    setBranchDisplay(branch?.name ?? "");
  }

  function handleSemesterChange(semester) {
    setCurrentSem(semester ? String(semester.value) : "");
  }

  useEffect(() => {
    if (!universityId) return;

    let mounted = true;
    supabase
      .from("program")
      .select("id, name, code")
      .eq("university_id", universityId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error: fetchError }) => {
        if (!mounted) return;
        if (fetchError) setLocalError(fetchError.message);
        else setPrograms(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, [universityId]);

  useEffect(() => {
    if (!programId) return;

    let mounted = true;
    supabase
      .from("branch")
      .select("id, name, code")
      .eq("program_id", programId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error: fetchError }) => {
        if (!mounted) return;
        if (fetchError) setLocalError(fetchError.message);
        else setBranches(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, [programId]);

  async function handleSubmit(event) {
    event.preventDefault();
    clearError();
    setLocalError("");

    if (
      !firstName.trim() ||
      !lastName.trim() ||
      !collegeId ||
      !universityId ||
      !programId ||
      !branchId ||
      !currentSem ||
      !phone.trim()
    ) {
      setLocalError("Please fill in all required fields.");
      return;
    }

    setSubmitting(true);
    try {
      await saveStudentDetails({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        collegeId: collegeId || null,
        universityId,
        programId,
        branchId,
        currentSem: Number(currentSem),
        phone: phone.trim(),
      });
      showToast("Your details have been saved.");
      navigate(ROUTES.dashboard, { replace: true });
    } catch (err) {
      setLocalError(err.message);
      showToast("Couldn't save your details. Please try again.", { type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = localError || error;

  if (loadingCatalog) {
    return (
      <div className="flex min-h-[12rem] items-center justify-center">
        <Loader size="lg" />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col p-4 sm:p-8">
      <div className="details-form mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <form className="flex flex-1 flex-col overflow-hidden" onSubmit={handleSubmit}>
          <div className="flex-1 space-y-5 overflow-y-auto p-6 sm:p-8">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">My details</h2>
              <p className="mt-1 text-sm text-slate-500">
                This helps us show the right question papers for your course.
              </p>
            </div>

            {displayError && <div className={BANNER_ERROR}>{displayError}</div>}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={FORM_LABEL}>
                First name <span className="text-red-500">*</span>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Jane"
                  autoComplete="given-name"
                  required
                  className={`${FORM_INPUT} mt-1.5`}
                />
              </label>

              <label className={FORM_LABEL}>
                Last name <span className="text-red-500">*</span>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Doe"
                  autoComplete="family-name"
                  required
                  className={`${FORM_INPUT} mt-1.5`}
                />
              </label>

              <div className="sm:col-span-2">
                <label htmlFor="college-input" className={FORM_LABEL}>
                  College <span className="text-red-500">*</span>
                </label>

                <div className="relative mt-1.5">
                  {collegeFocused && (
                    <div className="absolute bottom-full left-0 z-20 mb-2.5 w-full">
                      <div className={`${BANNER_WARNING} relative shadow-lg`}>
                        Your college name is key here — we analyze college-wise
                        internal question papers too, so choose carefully to
                        help you score higher on your internals.
                        <span className="absolute left-6 top-full -mt-1.5 h-3 w-3 rotate-45 border-b border-r border-amber-200 bg-amber-50" />
                      </div>
                    </div>
                  )}

                  <SearchableSelect
                    id="college-input"
                    displayValue={collegeDisplay}
                    onChange={(college) => {
                      setCollegeId(college?.id ?? "");
                      if (college) setCollegeDisplay(collegeLabel(college));
                    }}
                    onFocus={() => setCollegeFocused(true)}
                    onBlur={() => setCollegeFocused(false)}
                    fetchOptions={fetchColleges}
                    getOptionKey={(c) => c.id}
                    getOptionLabel={collegeLabel}
                    getOptionDescription={collegeDescription}
                    placeholder="Search by college name, short name, city or KEA code"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="university-input" className={FORM_LABEL}>
                  University <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="university-input"
                  displayValue={universityDisplay}
                  onChange={handleUniversityChange}
                  fetchOptions={fetchUniversityOptions}
                  getOptionKey={(u) => u.id}
                  getOptionLabel={(u) => u.name}
                  getOptionDescription={(u) => u.short_name}
                  placeholder="Search universities"
                  required
                  className="mt-1.5"
                />
              </div>

              <div>
                <label htmlFor="program-input" className={FORM_LABEL}>
                  Program <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="program-input"
                  displayValue={programDisplay}
                  onChange={handleProgramChange}
                  fetchOptions={fetchProgramOptions}
                  getOptionKey={(p) => p.id}
                  getOptionLabel={(p) => p.name}
                  getOptionDescription={(p) => p.code}
                  placeholder={universityId ? "Search programs" : "Select a university first"}
                  disabled={!universityId}
                  required
                  className="mt-1.5"
                />
              </div>

              <div>
                <label htmlFor="branch-input" className={FORM_LABEL}>
                  Branch <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="branch-input"
                  displayValue={branchDisplay}
                  onChange={handleBranchChange}
                  fetchOptions={fetchBranchOptions}
                  getOptionKey={(b) => b.id}
                  getOptionLabel={(b) => b.name}
                  getOptionDescription={(b) => b.code}
                  placeholder={programId ? "Search branches" : "Select a program first"}
                  disabled={!programId}
                  required
                  className="mt-1.5"
                />
              </div>

              <div>
                <label htmlFor="semester-input" className={FORM_LABEL}>
                  Current semester <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="semester-input"
                  displayValue={currentSem ? `Semester ${currentSem}` : ""}
                  onChange={handleSemesterChange}
                  fetchOptions={fetchSemesterOptions}
                  getOptionKey={(s) => s.value}
                  getOptionLabel={(s) => s.label}
                  placeholder="Search semesters"
                  required
                  className="mt-1.5"
                />
              </div>

              <label className={`${FORM_LABEL} sm:col-span-2`}>
                Phone number <span className="text-red-500">*</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  autoComplete="tel"
                  pattern="[0-9]{10}"
                  title="10-digit phone number"
                  required
                  className={`${FORM_INPUT} mt-1.5`}
                />
              </label>
            </div>
          </div>

          <div className="shrink-0 border-t border-slate-200 bg-white px-6 py-4 sm:px-8">
            <button type="submit" className={BTN_PRIMARY} disabled={submitting}>
              {submitting ? "Updating…" : "Update"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
