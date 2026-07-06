import SearchableSelect from "../core/SearchableSelect";
import { FORM_LABEL } from "../../styles/ui";
import { DetailsFieldError } from "./detailsFormUtils";

export default function DetailsAcademicFields({
  idPrefix = "",
  universityDisplay,
  programDisplay,
  branchDisplay,
  universityId,
  programId,
  onUniversityChange,
  onProgramChange,
  onBranchChange,
  fetchUniversityOptions,
  fetchProgramOptions,
  fetchBranchOptions,
  fieldErrors = {},
  semesterDisplay,
  onSemesterChange,
  fetchSemesterOptions,
}) {
  const universityInputId = idPrefix ? `${idPrefix}-university-input` : "university-input";
  const programInputId = idPrefix ? `${idPrefix}-program-input` : "program-input";
  const branchInputId = idPrefix ? `${idPrefix}-branch-input` : "branch-input";
  const semesterInputId = idPrefix ? `${idPrefix}-semester-input` : "semester-input";

  return (
    <>
      <div className={`details-form__field${fieldErrors.university ? " details-form__control--invalid" : ""}`}>
        <label htmlFor={universityInputId} className={FORM_LABEL}>
          University <span className="text-red-500">*</span>
        </label>
        <SearchableSelect
          id={universityInputId}
          displayValue={universityDisplay}
          onChange={onUniversityChange}
          fetchOptions={fetchUniversityOptions}
          getOptionKey={(university) => university.id}
          getOptionLabel={(university) => university.name}
          getOptionDescription={(university) => university.short_name}
          placeholder="Search universities"
          selectionAsPlaceholder
          className="mt-1"
        />
        <DetailsFieldError id={`${idPrefix || "default"}-university-error`} message={fieldErrors.university} />
      </div>

      <div className={`details-form__field${fieldErrors.program ? " details-form__control--invalid" : ""}`}>
        <label htmlFor={programInputId} className={FORM_LABEL}>
          Program <span className="text-red-500">*</span>
        </label>
        <SearchableSelect
          id={programInputId}
          displayValue={programDisplay}
          onChange={onProgramChange}
          fetchOptions={fetchProgramOptions}
          getOptionKey={(program) => program.id}
          getOptionLabel={(program) => program.name}
          getOptionDescription={(program) => program.code}
          placeholder={universityId ? "Search programs" : "Select a university first"}
          selectionAsPlaceholder
          disabled={!universityId}
          className="mt-1"
        />
        <DetailsFieldError id={`${idPrefix || "default"}-program-error`} message={fieldErrors.program} />
      </div>

      <div className={`details-form__field${fieldErrors.branch ? " details-form__control--invalid" : ""}`}>
        <label htmlFor={branchInputId} className={FORM_LABEL}>
          Branch <span className="text-red-500">*</span>
        </label>
        <SearchableSelect
          id={branchInputId}
          displayValue={branchDisplay}
          onChange={onBranchChange}
          fetchOptions={fetchBranchOptions}
          getOptionKey={(branch) => branch.id}
          getOptionLabel={(branch) => branch.name}
          getOptionDescription={(branch) => branch.code}
          placeholder={programId ? "Search branches" : "Select a program first"}
          selectionAsPlaceholder
          disabled={!programId}
          className="mt-1"
        />
        <DetailsFieldError id={`${idPrefix || "default"}-branch-error`} message={fieldErrors.branch} />
      </div>

      {fetchSemesterOptions ? (
        <div className={`details-form__field${fieldErrors.currentSem ? " details-form__control--invalid" : ""}`}>
          <label htmlFor={semesterInputId} className={FORM_LABEL}>
            Current semester <span className="text-red-500">*</span>
          </label>
          <SearchableSelect
            id={semesterInputId}
            displayValue={semesterDisplay}
            onChange={onSemesterChange}
            fetchOptions={fetchSemesterOptions}
            getOptionKey={(semester) => semester.value}
            getOptionLabel={(semester) => semester.label}
            placeholder="Search semesters"
            selectionAsPlaceholder
            className="mt-1"
          />
          <DetailsFieldError id={`${idPrefix || "default"}-semester-error`} message={fieldErrors.currentSem} />
        </div>
      ) : null}
    </>
  );
}
