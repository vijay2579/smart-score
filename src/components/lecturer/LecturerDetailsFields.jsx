import DetailsAcademicFields from "../details/DetailsAcademicFields";
import DetailsCollegeField from "../details/DetailsCollegeField";
import DetailsSubjectMultiSelect from "../details/DetailsSubjectMultiSelect";
import { FORM_INPUT, FORM_LABEL } from "../../styles/ui";

const LECTURER_COLLEGE_TIP =
  "Choose your college carefully, or use the other option if it is missing.";

export default function LecturerDetailsFields({
  bio,
  onBioChange,
  fieldErrors,
  lecturerCollegeDisplay,
  lecturerCollegeFocused,
  onLecturerCollegeFocus,
  onLecturerCollegeBlur,
  onLecturerCollegeChange,
  lecturerCollegeIsOther,
  lecturerCollegeOtherName,
  onLecturerCollegeOtherNameChange,
  fetchCollegeOptions,
  lecturerUniversityDisplay,
  onLecturerUniversityChange,
  fetchUniversityOptions,
  lecturerUniversityId,
  lecturerProgramId,
  lecturerProgramDisplay,
  onLecturerProgramChange,
  fetchProgramOptions,
  lecturerBranchDisplay,
  onLecturerBranchChange,
  fetchBranchOptions,
  lecturerBranchId,
  lecturerSubjectOptions,
  selectedSubjectIds,
  onSelectedSubjectIdsChange,
  onSubjectSearch,
  onSubjectsMenuOpen,
  subjectsLoading = false,
  subjectsLoadError = "",
}) {
  return (
    <>
      <DetailsCollegeField
        idPrefix="lecturer"
        displayValue={lecturerCollegeDisplay}
        onChange={onLecturerCollegeChange}
        onFocus={onLecturerCollegeFocus}
        onBlur={onLecturerCollegeBlur}
        fetchOptions={fetchCollegeOptions}
        isOther={lecturerCollegeIsOther}
        otherName={lecturerCollegeOtherName}
        onOtherNameChange={onLecturerCollegeOtherNameChange}
        fieldErrors={fieldErrors}
        tip={LECTURER_COLLEGE_TIP}
        showTip={lecturerCollegeFocused}
      />

      <DetailsAcademicFields
        idPrefix="lecturer"
        universityDisplay={lecturerUniversityDisplay}
        programDisplay={lecturerProgramDisplay}
        branchDisplay={lecturerBranchDisplay}
        universityId={lecturerUniversityId}
        programId={lecturerProgramId}
        onUniversityChange={onLecturerUniversityChange}
        onProgramChange={onLecturerProgramChange}
        onBranchChange={onLecturerBranchChange}
        fetchUniversityOptions={fetchUniversityOptions}
        fetchProgramOptions={fetchProgramOptions}
        fetchBranchOptions={fetchBranchOptions}
        fieldErrors={fieldErrors}
      />

      <DetailsSubjectMultiSelect
        branchId={lecturerBranchId}
        subjectOptions={lecturerSubjectOptions}
        selectedIds={selectedSubjectIds}
        onChange={onSelectedSubjectIdsChange}
        onSearch={onSubjectSearch}
        onOpen={onSubjectsMenuOpen}
        loading={subjectsLoading}
        loadError={subjectsLoadError}
        fieldErrors={fieldErrors}
      />

      <label className={`${FORM_LABEL} details-form__field--full`}>
        Short bio
        <textarea
          value={bio}
          onChange={(e) => onBioChange(e.target.value)}
          placeholder="Optional — your teaching background"
          rows={3}
          className={`${FORM_INPUT} mt-1`}
        />
      </label>
    </>
  );
}
