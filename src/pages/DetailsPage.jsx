import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useOnboardingTour } from "../context/OnboardingTourContext";
import useStudentDetailsCatalog, { collegeLabel } from "../hooks/useStudentDetailsCatalog";
import { ROUTES } from "../routes/paths";
import { isDetailsComplete } from "../lib/auth";
import { hasCompletedTour, markTourPending } from "../lib/onboardingTour";
import {
  isOtherCollegeOption,
  OTHER_COLLEGE_OPTION,
} from "../utils/collegeFormUtils";
import Loader from "../components/core/Loader";
import SearchableSelect from "../components/core/SearchableSelect";
import AppButton from "../components/core/AppButton";
import { BANNER_ERROR, BANNER_WARNING, FORM_INPUT, FORM_LABEL } from "../styles/ui";
import "../styles/component/DetailsForm.scss";

export default function DetailsPage() {
  const navigate = useNavigate();
  const { profile, user, saveStudentDetails, error, clearError } = useAuth();
  const { showToast } = useToast();
  const { startTour } = useOnboardingTour();
  const {
    loadingCatalog,
    catalogError,
    setCatalogError,
    fetchColleges,
    fetchUniversityOptions,
    fetchProgramOptions,
    fetchBranchOptions,
    fetchSemesterOptions,
    handleUniversityChange,
    handleProgramChange,
    initCatalogFromProfile,
    universityId,
    programId,
  } = useStudentDetailsCatalog();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [collegeId, setCollegeId] = useState("");
  const [collegeDisplay, setCollegeDisplay] = useState("");
  const [collegeIsOther, setCollegeIsOther] = useState(false);
  const [collegeOtherName, setCollegeOtherName] = useState("");
  const [collegeFocused, setCollegeFocused] = useState(false);
  const [universityDisplay, setUniversityDisplay] = useState("");
  const [programDisplay, setProgramDisplay] = useState("");
  const [branchId, setBranchId] = useState("");
  const [branchDisplay, setBranchDisplay] = useState("");
  const [currentSem, setCurrentSem] = useState("");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");

  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current || !profile) return;
    initializedRef.current = true;

    setFirstName(profile.first_name ?? "");
    setLastName(profile.last_name ?? "");
    if (profile.college_other_name?.trim()) {
      setCollegeIsOther(true);
      setCollegeOtherName(profile.college_other_name.trim());
      setCollegeId("");
      setCollegeDisplay(OTHER_COLLEGE_OPTION.canonical_name);
    } else {
      setCollegeIsOther(false);
      setCollegeOtherName("");
      setCollegeId(profile.college_id ?? "");
      setCollegeDisplay(collegeLabel(profile.college));
    }
    initCatalogFromProfile(profile);
    setUniversityDisplay(profile.university?.name ?? "");
    setProgramDisplay(profile.program?.name ?? "");
    setBranchId(profile.branch_id ?? "");
    setBranchDisplay(profile.branch?.name ?? "");
    setCurrentSem(profile.current_sem ? String(profile.current_sem) : "");
    setPhone(profile.phone ?? "");
  }, [profile, initCatalogFromProfile]);

  async function handleSubmit(event) {
    event.preventDefault();
    clearError();
    setLocalError("");
    setCatalogError("");

    const hasCollege = collegeIsOther ? collegeOtherName.trim() : collegeId;

    if (
      !firstName.trim() ||
      !lastName.trim() ||
      !hasCollege ||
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
    const wasComplete = isDetailsComplete(profile);
    try {
      const nextProfile = await saveStudentDetails({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        collegeId: collegeIsOther ? null : collegeId || null,
        collegeOtherName: collegeIsOther ? collegeOtherName.trim() : null,
        universityId,
        programId,
        branchId,
        currentSem: Number(currentSem),
        phone: phone.trim(),
      });
      showToast("Your details have been saved.");

      const justCompletedDetails = !wasComplete && isDetailsComplete(nextProfile);
      if (justCompletedDetails) {
        markTourPending();
        navigate(ROUTES.mostAppeared, { replace: true, state: { startTour: true } });
        if (user?.id && !hasCompletedTour(user.id)) {
          window.setTimeout(() => startTour(), 700);
        }
      }
    } catch (err) {
      setLocalError(err.message);
      showToast("Couldn't save your details. Please try again.", { type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = localError || catalogError || error;
  const detailsComplete = isDetailsComplete(profile);

  const fetchCollegeOptions = async (query) => {
    const results = await fetchColleges(query);
    return [...results, OTHER_COLLEGE_OPTION];
  };

  function handleCollegeChange(college) {
    if (!college) {
      setCollegeIsOther(false);
      setCollegeOtherName("");
      setCollegeId("");
      setCollegeDisplay("");
      return;
    }

    if (isOtherCollegeOption(college)) {
      setCollegeIsOther(true);
      setCollegeId("");
      setCollegeDisplay(OTHER_COLLEGE_OPTION.canonical_name);
      return;
    }

    setCollegeIsOther(false);
    setCollegeOtherName("");
    setCollegeId(college.id ?? "");
    setCollegeDisplay(collegeLabel(college));
  }

  if (loadingCatalog) {
    return (
      <div className="details-form-page flex min-h-[10rem] items-center justify-center">
        <Loader size="lg" />
      </div>
    );
  }

  return (
    <div className="details-form-page">
      <div className="details-form mx-auto w-full max-w-5xl">
        <form className="flex max-h-[calc(100vh-7rem)] flex-col overflow-hidden" onSubmit={handleSubmit}>
          <div className="details-form__scroll">
            <div className="details-form__header">
              <h2 className="details-form__title">My details</h2>
              <p className="details-form__subtitle">
                This helps us show the right question papers for your course.
              </p>
            </div>

            {!detailsComplete && (
              <div className="details-form__notice" role="status">
                <strong>Complete your profile to unlock the app.</strong> Fill in every field marked
                with <span className="text-red-500">*</span>, then tap <strong>Update</strong>. After
                that you can open Top Questions, Key Topics, Paper Archive, and other pages from the
                sidebar.
              </div>
            )}

            {displayError && <div className={`${BANNER_ERROR} mb-3`}>{displayError}</div>}

            <div className="details-form__grid">
              <label className={FORM_LABEL}>
                First name <span className="text-red-500">*</span>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Jane"
                  autoComplete="given-name"
                  required
                  className={`${FORM_INPUT} mt-1`}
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
                  className={`${FORM_INPUT} mt-1`}
                />
              </label>

              <label className={FORM_LABEL}>
                Current semester <span className="text-red-500">*</span>
                <SearchableSelect
                  id="semester-input"
                  displayValue={currentSem ? `Semester ${currentSem}` : ""}
                  onChange={(semester) => setCurrentSem(semester ? String(semester.value) : "")}
                  fetchOptions={fetchSemesterOptions}
                  getOptionKey={(s) => s.value}
                  getOptionLabel={(s) => s.label}
                  placeholder="Search semesters"
                  selectionAsPlaceholder
                  required
                  className="mt-1"
                />
              </label>

              <div className="details-form__field--full details-form__college-wrap">
                <label htmlFor="college-input" className={FORM_LABEL}>
                  College <span className="text-red-500">*</span>
                </label>

                {collegeFocused && (
                  <div className="details-form__college-tip">
                    <div className={`${BANNER_WARNING} relative shadow-lg`}>
                      Your college name is key here — we analyze college-wise internal question papers too,
                      so choose carefully to help you score higher on your internals.
                      <span className="absolute left-6 top-full -mt-1.5 h-3 w-3 rotate-45 border-b border-r border-amber-200 bg-amber-50" />
                    </div>
                  </div>
                )}

                <SearchableSelect
                  id="college-input"
                  displayValue={collegeDisplay}
                  onChange={handleCollegeChange}
                  onFocus={() => setCollegeFocused(true)}
                  onBlur={() => setCollegeFocused(false)}
                  fetchOptions={fetchCollegeOptions}
                  getOptionKey={(c) => c.id}
                  getOptionLabel={collegeLabel}
                  getOptionDescription={(college) =>
                    isOtherCollegeOption(college)
                      ? "Type your college name below"
                      : [college.short_name, college.city, college.kea_code ? `KEA ${college.kea_code}` : null]
                          .filter(Boolean)
                          .join(" • ")
                  }
                  placeholder="Search by college name, short name, city or KEA code"
                  selectionAsPlaceholder
                  required={!collegeIsOther}
                  className="mt-1"
                />

                {collegeIsOther && (
                  <label className={`${FORM_LABEL} details-form__other-college`}>
                    Your college name <span className="text-red-500">*</span>
                    <input
                      type="text"
                      value={collegeOtherName}
                      onChange={(e) => setCollegeOtherName(e.target.value)}
                      placeholder="e.g. ABC Institute of Technology, Bengaluru"
                      autoComplete="organization"
                      required
                      className={`${FORM_INPUT} mt-1`}
                    />
                  </label>
                )}
              </div>

              <div>
                <label htmlFor="university-input" className={FORM_LABEL}>
                  University <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="university-input"
                  displayValue={universityDisplay}
                  onChange={(university) => {
                    const selected = handleUniversityChange(university);
                    setUniversityDisplay(selected?.name ?? "");
                    setProgramDisplay("");
                    setBranchId("");
                    setBranchDisplay("");
                  }}
                  fetchOptions={fetchUniversityOptions}
                  getOptionKey={(u) => u.id}
                  getOptionLabel={(u) => u.name}
                  getOptionDescription={(u) => u.short_name}
                  placeholder="Search universities"
                  selectionAsPlaceholder
                  required
                  className="mt-1"
                />
              </div>

              <div>
                <label htmlFor="program-input" className={FORM_LABEL}>
                  Program <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="program-input"
                  displayValue={programDisplay}
                  onChange={(program) => {
                    const selected = handleProgramChange(program);
                    setProgramDisplay(selected?.name ?? "");
                    setBranchId("");
                    setBranchDisplay("");
                  }}
                  fetchOptions={fetchProgramOptions}
                  getOptionKey={(p) => p.id}
                  getOptionLabel={(p) => p.name}
                  getOptionDescription={(p) => p.code}
                  placeholder={universityId ? "Search programs" : "Select a university first"}
                  selectionAsPlaceholder
                  disabled={!universityId}
                  required
                  className="mt-1"
                />
              </div>

              <div>
                <label htmlFor="branch-input" className={FORM_LABEL}>
                  Branch <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="branch-input"
                  displayValue={branchDisplay}
                  onChange={(branch) => {
                    setBranchId(branch?.id ?? "");
                    setBranchDisplay(branch?.name ?? "");
                  }}
                  fetchOptions={fetchBranchOptions}
                  getOptionKey={(b) => b.id}
                  getOptionLabel={(b) => b.name}
                  getOptionDescription={(b) => b.code}
                  placeholder={programId ? "Search branches" : "Select a program first"}
                  selectionAsPlaceholder
                  disabled={!programId}
                  required
                  className="mt-1"
                />
              </div>

              <label className={`${FORM_LABEL} details-form__field--full`}>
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
                  className={`${FORM_INPUT} mt-1`}
                />
              </label>
            </div>
          </div>

          <div className="details-form__footer">
            <AppButton type="submit" fullWidth disabled={submitting}>
              {submitting ? "Updating…" : "Update"}
            </AppButton>
          </div>
        </form>
      </div>
    </div>
  );
}
