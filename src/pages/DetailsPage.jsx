import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useOnboardingTour } from "../context/OnboardingTourContext";
import useStudentDetailsCatalog from "../hooks/useStudentDetailsCatalog";
import useAcademicCatalog from "../hooks/useAcademicCatalog";
import { ROUTES } from "../routes/paths";
import { isDetailsComplete } from "../lib/auth";
import { hasLecturerAccount, isActiveLecturer, isLecturerOnboardingComplete } from "../lib/lecturerAccount";
import { isAppOnboardingComplete } from "../lib/lecturer/onboarding";
import { hasCompletedTour, markTourPending } from "../lib/onboardingTour";
import { useGetMyLecturerSubjectsQuery, useGetSubjectOptionsQuery } from "../store/contentApi";
import {
  applyCollegeSelection,
  collegeLabel,
  OTHER_COLLEGE_OPTION,
} from "../utils/collegeFormUtils";
import Loader from "../components/core/Loader";
import SearchableSelect from "../components/core/SearchableSelect";
import AppButton from "../components/core/AppButton";
import DetailsAcademicFields from "../components/details/DetailsAcademicFields";
import DetailsCollegeField from "../components/details/DetailsCollegeField";
import LecturerDetailsFields from "../components/lecturer/LecturerDetailsFields";
import { useLecturerSettings } from "../context/LecturerSettingsContext";
import {
  DetailsFieldError,
  detailsInputClass,
  validateLecturerDetailsFields,
  validateStudentDetailsFields,
} from "../components/details/detailsFormUtils";
import { BANNER_WARNING, FORM_LABEL } from "../styles/ui";
import "../styles/component/DetailsForm.scss";

const ACCOUNT_TYPE_OPTIONS = [
  {
    id: "student",
    label: "Student",
    description: "Browse question papers and reports for your course",
  },
  {
    id: "lecturer",
    label: "Lecturer",
    description: "Submit and review answers for students in your subjects",
  },
];

const STUDENT_COLLEGE_TIP =
  "Your college name is key here — we analyze college-wise internal question papers too, so choose carefully to help you score higher on your internals.";

function accountTypeLabel(type) {
  if (!type) return "";
  return ACCOUNT_TYPE_OPTIONS.find((option) => option.id === type)?.label ?? "";
}

async function fetchAccountTypeOptions(query) {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return ACCOUNT_TYPE_OPTIONS;
  return ACCOUNT_TYPE_OPTIONS.filter(
    (option) =>
      option.label.toLowerCase().includes(trimmed) ||
      option.description.toLowerCase().includes(trimmed),
  );
}

export default function DetailsPage() {
  const navigate = useNavigate();
  const { profile, lecturer, user, saveStudentDetails, saveLecturerDetails, error, clearError } = useAuth();
  const { showToast } = useToast();
  const { publishedAnswersForFullAccess } = useLecturerSettings();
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
  const [accountType, setAccountType] = useState("");
  const [bio, setBio] = useState("");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);
  const [lecturerCollegeId, setLecturerCollegeId] = useState("");
  const [lecturerCollegeDisplay, setLecturerCollegeDisplay] = useState("");
  const [lecturerCollegeIsOther, setLecturerCollegeIsOther] = useState(false);
  const [lecturerCollegeOtherName, setLecturerCollegeOtherName] = useState("");
  const [lecturerCollegeFocused, setLecturerCollegeFocused] = useState(false);
  const [lecturerUniversityId, setLecturerUniversityId] = useState("");
  const [lecturerUniversityDisplay, setLecturerUniversityDisplay] = useState("");
  const [lecturerProgramId, setLecturerProgramId] = useState("");
  const [lecturerProgramDisplay, setLecturerProgramDisplay] = useState("");
  const [lecturerBranchId, setLecturerBranchId] = useState("");
  const [lecturerBranchDisplay, setLecturerBranchDisplay] = useState("");
  const [subjectSearch, setSubjectSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState("");

  const { data: myLecturerSubjects = [] } = useGetMyLecturerSubjectsQuery(profile?.id, {
    skip: !profile?.id || !hasLecturerAccount(lecturer),
  });

  const {
    data: lecturerSubjectOptions = [],
    isFetching: subjectsLoading,
    error: subjectsQueryError,
    refetch: refetchLecturerSubjects,
  } = useGetSubjectOptionsQuery(
    { branchId: lecturerBranchId, search: subjectSearch },
    { skip: !lecturerBranchId || accountType !== "lecturer" },
  );

  const subjectsLoadError = subjectsQueryError?.message ?? "";

  const {
    fetchUniversityOptions: fetchLecturerUniversityOptions,
    fetchProgramOptions: fetchLecturerProgramOptions,
    fetchBranchOptions: fetchLecturerBranchOptions,
  } = useAcademicCatalog(lecturerUniversityId, lecturerProgramId);

  const accountTypeLocked = hasLecturerAccount(lecturer) || isDetailsComplete(profile);

  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current || !profile) return;
    initializedRef.current = true;

    if (hasLecturerAccount(lecturer)) {
      setAccountType("lecturer");
      setFirstName(lecturer.firstName ?? profile.first_name ?? "");
      setLastName(lecturer.lastName ?? profile.last_name ?? "");
      setPhone(lecturer.phone ?? "");
      setBio(lecturer.bio ?? "");
      if (lecturer.collegeOtherName?.trim()) {
        setLecturerCollegeIsOther(true);
        setLecturerCollegeOtherName(lecturer.collegeOtherName.trim());
        setLecturerCollegeId("");
        setLecturerCollegeDisplay(OTHER_COLLEGE_OPTION.canonical_name);
      } else {
        setLecturerCollegeIsOther(false);
        setLecturerCollegeOtherName("");
        setLecturerCollegeId(lecturer.collegeId ?? "");
        setLecturerCollegeDisplay(collegeLabel(lecturer.college));
      }
      setLecturerUniversityId(lecturer.universityId ?? "");
      setLecturerUniversityDisplay(lecturer.university?.name ?? "");
      setLecturerProgramId(lecturer.programId ?? "");
      setLecturerProgramDisplay(lecturer.program?.name ?? "");
      setLecturerBranchId(lecturer.branchId ?? "");
      setLecturerBranchDisplay(lecturer.branch?.name ?? "");
      return;
    }

    if (isDetailsComplete(profile)) {
      setAccountType("student");
    }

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
  }, [profile, lecturer, initCatalogFromProfile]);

  useEffect(() => {
    if (myLecturerSubjects.length === 0) return;
    setSelectedSubjectIds(myLecturerSubjects.map((row) => row.subjectId));
  }, [myLecturerSubjects]);

  useEffect(() => {
    setSubjectSearch("");
    if (!lecturerBranchId) {
      setSelectedSubjectIds([]);
    }
  }, [lecturerBranchId]);

  function clearFieldError(key) {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    clearError();
    setSubmitError("");
    setFieldErrors({});
    setCatalogError("");

    if (!accountType) {
      setFieldErrors({ accountType: "Select whether you are a student or lecturer." });
      return;
    }

    if (accountType === "lecturer") {
      const errors = validateLecturerDetailsFields({
        firstName,
        lastName,
        phone,
        lecturerCollegeIsOther,
        lecturerCollegeId,
        lecturerCollegeOtherName,
        lecturerUniversityId,
        lecturerProgramId,
        lecturerBranchId,
        selectedSubjectIds,
      });
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }

      setSubmitting(true);
      const wasComplete = isLecturerOnboardingComplete(lecturer);
      try {
        const nextLecturer = await saveLecturerDetails({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          collegeId: lecturerCollegeIsOther ? null : lecturerCollegeId || null,
          collegeOtherName: lecturerCollegeIsOther ? lecturerCollegeOtherName.trim() : null,
          universityId: lecturerUniversityId,
          programId: lecturerProgramId,
          branchId: lecturerBranchId,
          bio: bio.trim(),
          subjectIds: selectedSubjectIds,
        });
        showToast("Your lecturer profile has been saved. You can explore the app while we verify your account.");

        const justCompleted = !wasComplete && isLecturerOnboardingComplete(nextLecturer);
        if (justCompleted) {
          navigate(ROUTES.dashboard, { replace: true });
        }
      } catch (err) {
        setSubmitError(err.message);
        showToast("Couldn't save your lecturer profile. Please try again.", { type: "error" });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const errors = validateStudentDetailsFields({
      firstName,
      lastName,
      phone,
      collegeIsOther,
      collegeId,
      collegeOtherName,
      universityId,
      programId,
      branchId,
      currentSem,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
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
        navigate(ROUTES.dashboard, { replace: true, state: { startTour: true } });
        if (user?.id && !hasCompletedTour(user.id)) {
          window.setTimeout(() => startTour(), 700);
        }
      }
    } catch (err) {
      setSubmitError(err.message);
      showToast("Couldn't save your details. Please try again.", { type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  const formError = catalogError || error || submitError;
  const onboardingComplete = isAppOnboardingComplete(profile, lecturer);
  const isLecturerForm = accountType === "lecturer";
  const isStudentForm = accountType === "student";

  const fetchCollegeOptions = async (query) => {
    const results = await fetchColleges(query);
    return [...results, OTHER_COLLEGE_OPTION];
  };

  function handleCollegeChange(college) {
    applyCollegeSelection(college, {
      setIsOther: setCollegeIsOther,
      setOtherName: setCollegeOtherName,
      setId: setCollegeId,
      setDisplay: setCollegeDisplay,
    });
  }

  function handleLecturerCollegeChange(college) {
    applyCollegeSelection(college, {
      setIsOther: setLecturerCollegeIsOther,
      setOtherName: setLecturerCollegeOtherName,
      setId: setLecturerCollegeId,
      setDisplay: setLecturerCollegeDisplay,
    });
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
                {isLecturerForm
                  ? "Tell us about yourself as a lecturer. You'll browse with free preview limits until enough of your answers are published for students."
                  : isStudentForm
                    ? "This helps us show the right question papers for your course."
                    : "Choose student or lecturer below, then complete your profile."}
              </p>
            </div>

            {!onboardingComplete && (
              <div className="details-form__notice" role="status">
                <strong>Complete your profile to unlock the app.</strong>{" "}
                {isLecturerForm
                  ? "Fill in every lecturer field marked with * and select your subject specializations."
                  : isStudentForm
                    ? "Fill in every student field marked with *, then tap Update."
                    : "Start by selecting student or lecturer."}{" "}
                After that you can browse with free preview limits until you unlock subjects.
              </div>
            )}

            {isLecturerForm && hasLecturerAccount(lecturer) ? (
              <div className={`${BANNER_WARNING} mb-3`} role="status">
                {isActiveLecturer(lecturer) ? (
                  <>
                    You are a <strong>verified lecturer</strong>. Full browse access applies to your subject
                    specializations, and you can add rich answers (including images under 1 MB) on any question.
                  </>
                ) : (
                  <>
                    Your lecturer account is <strong>pending verification</strong>. Submitting answers unlocks after
                    an administrator verifies you and sets your status to active. Until then, full browse access can
                    also unlock after {publishedAnswersForFullAccess} published answers are visible to students.
                  </>
                )}
              </div>
            ) : null}

            {formError ? (
              <div className="details-form__form-error" role="alert">
                {formError}
              </div>
            ) : null}

            <div className="details-form__grid">
              <div
                className={`details-form__field details-form__field--full${fieldErrors.accountType ? " details-form__control--invalid" : ""}`}
              >
                <label htmlFor="account-type-input" className={FORM_LABEL}>
                  I am a <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  id="account-type-input"
                  displayValue={accountTypeLabel(accountType)}
                  onChange={(option) => {
                    if (!option) {
                      setAccountType("");
                      setFieldErrors({});
                      return;
                    }
                    setAccountType(option.id);
                    setFieldErrors({});
                  }}
                  fetchOptions={fetchAccountTypeOptions}
                  getOptionKey={(option) => option.id}
                  getOptionLabel={(option) => option.label}
                  getOptionDescription={(option) => option.description}
                  placeholder="Select student or lecturer"
                  selectionAsPlaceholder
                  disabled={accountTypeLocked}
                  emptyListMessage="No matching account types."
                  className="mt-1"
                />
                <DetailsFieldError id="account-type-error" message={fieldErrors.accountType} />
              </div>

              <div className="details-form__field">
                <label htmlFor="first-name-input" className={FORM_LABEL}>
                  First name <span className="text-red-500">*</span>
                </label>
                <input
                  id="first-name-input"
                  type="text"
                  value={firstName}
                  onChange={(e) => {
                    setFirstName(e.target.value);
                    clearFieldError("firstName");
                  }}
                  placeholder="Jane"
                  autoComplete="given-name"
                  aria-invalid={Boolean(fieldErrors.firstName)}
                  aria-describedby={fieldErrors.firstName ? "first-name-error" : undefined}
                  className={detailsInputClass(fieldErrors.firstName)}
                />
                <DetailsFieldError id="first-name-error" message={fieldErrors.firstName} />
              </div>

              <div className="details-form__field">
                <label htmlFor="last-name-input" className={FORM_LABEL}>
                  Last name <span className="text-red-500">*</span>
                </label>
                <input
                  id="last-name-input"
                  type="text"
                  value={lastName}
                  onChange={(e) => {
                    setLastName(e.target.value);
                    clearFieldError("lastName");
                  }}
                  placeholder="Doe"
                  autoComplete="family-name"
                  aria-invalid={Boolean(fieldErrors.lastName)}
                  aria-describedby={fieldErrors.lastName ? "last-name-error" : undefined}
                  className={detailsInputClass(fieldErrors.lastName)}
                />
                <DetailsFieldError id="last-name-error" message={fieldErrors.lastName} />
              </div>

              <div className="details-form__field">
                <label htmlFor="phone-input" className={FORM_LABEL}>
                  Phone number <span className="text-red-500">*</span>
                </label>
                <input
                  id="phone-input"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearFieldError("phone");
                  }}
                  placeholder="9876543210"
                  autoComplete="tel"
                  inputMode="numeric"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={fieldErrors.phone ? "phone-error" : undefined}
                  className={detailsInputClass(fieldErrors.phone)}
                />
                <DetailsFieldError id="phone-error" message={fieldErrors.phone} />
              </div>

              {isLecturerForm ? (
                <LecturerDetailsFields
                  bio={bio}
                  onBioChange={setBio}
                  fieldErrors={fieldErrors}
                  lecturerCollegeDisplay={lecturerCollegeDisplay}
                  lecturerCollegeFocused={lecturerCollegeFocused}
                  onLecturerCollegeFocus={() => setLecturerCollegeFocused(true)}
                  onLecturerCollegeBlur={() => setLecturerCollegeFocused(false)}
                  onLecturerCollegeChange={(college) => {
                    handleLecturerCollegeChange(college);
                    clearFieldError("college");
                    clearFieldError("collegeOther");
                  }}
                  lecturerCollegeIsOther={lecturerCollegeIsOther}
                  lecturerCollegeOtherName={lecturerCollegeOtherName}
                  onLecturerCollegeOtherNameChange={(value) => {
                    setLecturerCollegeOtherName(value);
                    clearFieldError("collegeOther");
                  }}
                  fetchCollegeOptions={fetchCollegeOptions}
                  lecturerUniversityId={lecturerUniversityId}
                  lecturerUniversityDisplay={lecturerUniversityDisplay}
                  onLecturerUniversityChange={(university) => {
                    setLecturerUniversityId(university?.id ?? "");
                    setLecturerUniversityDisplay(university?.name ?? "");
                    setLecturerProgramId("");
                    setLecturerProgramDisplay("");
                    setLecturerBranchId("");
                    setLecturerBranchDisplay("");
                    setSelectedSubjectIds([]);
                    clearFieldError("university");
                    clearFieldError("program");
                    clearFieldError("branch");
                    clearFieldError("subjects");
                  }}
                  fetchUniversityOptions={fetchLecturerUniversityOptions}
                  lecturerProgramId={lecturerProgramId}
                  lecturerProgramDisplay={lecturerProgramDisplay}
                  onLecturerProgramChange={(program) => {
                    setLecturerProgramId(program?.id ?? "");
                    setLecturerProgramDisplay(program?.name ?? "");
                    setLecturerBranchId("");
                    setLecturerBranchDisplay("");
                    setSelectedSubjectIds([]);
                    clearFieldError("program");
                    clearFieldError("branch");
                    clearFieldError("subjects");
                  }}
                  fetchProgramOptions={fetchLecturerProgramOptions}
                  lecturerBranchDisplay={lecturerBranchDisplay}
                  onLecturerBranchChange={(branch) => {
                    setLecturerBranchId(branch?.id ?? "");
                    setLecturerBranchDisplay(branch?.name ?? "");
                    setSelectedSubjectIds([]);
                    clearFieldError("branch");
                    clearFieldError("subjects");
                  }}
                  fetchBranchOptions={fetchLecturerBranchOptions}
                  lecturerBranchId={lecturerBranchId}
                  lecturerSubjectOptions={lecturerSubjectOptions}
                  selectedSubjectIds={selectedSubjectIds}
                  onSelectedSubjectIdsChange={(ids) => {
                    setSelectedSubjectIds(ids);
                    clearFieldError("subjects");
                  }}
                  onSubjectSearch={setSubjectSearch}
                  onSubjectsMenuOpen={() => refetchLecturerSubjects()}
                  subjectsLoading={subjectsLoading}
                  subjectsLoadError={subjectsLoadError}
                />
              ) : isStudentForm ? (
                <>
                  <DetailsCollegeField
                    displayValue={collegeDisplay}
                    onChange={(college) => {
                      handleCollegeChange(college);
                      clearFieldError("college");
                      clearFieldError("collegeOther");
                    }}
                    onFocus={() => setCollegeFocused(true)}
                    onBlur={() => setCollegeFocused(false)}
                    fetchOptions={fetchCollegeOptions}
                    isOther={collegeIsOther}
                    otherName={collegeOtherName}
                    onOtherNameChange={(value) => {
                      setCollegeOtherName(value);
                      clearFieldError("collegeOther");
                    }}
                    fieldErrors={fieldErrors}
                    tip={STUDENT_COLLEGE_TIP}
                    showTip={collegeFocused}
                  />

                  <DetailsAcademicFields
                    universityDisplay={universityDisplay}
                    programDisplay={programDisplay}
                    branchDisplay={branchDisplay}
                    universityId={universityId}
                    programId={programId}
                    onUniversityChange={(university) => {
                      const selected = handleUniversityChange(university);
                      setUniversityDisplay(selected?.name ?? "");
                      setProgramDisplay("");
                      setBranchId("");
                      setBranchDisplay("");
                      clearFieldError("university");
                      clearFieldError("program");
                      clearFieldError("branch");
                    }}
                    onProgramChange={(program) => {
                      const selected = handleProgramChange(program);
                      setProgramDisplay(selected?.name ?? "");
                      setBranchId("");
                      setBranchDisplay("");
                      clearFieldError("program");
                      clearFieldError("branch");
                    }}
                    onBranchChange={(branch) => {
                      setBranchId(branch?.id ?? "");
                      setBranchDisplay(branch?.name ?? "");
                      clearFieldError("branch");
                    }}
                    fetchUniversityOptions={fetchUniversityOptions}
                    fetchProgramOptions={fetchProgramOptions}
                    fetchBranchOptions={fetchBranchOptions}
                    fieldErrors={fieldErrors}
                    semesterDisplay={currentSem ? `Semester ${currentSem}` : ""}
                    onSemesterChange={(semester) => {
                      setCurrentSem(semester ? String(semester.value) : "");
                      clearFieldError("currentSem");
                    }}
                    fetchSemesterOptions={fetchSemesterOptions}
                  />
                </>
              ) : null}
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
