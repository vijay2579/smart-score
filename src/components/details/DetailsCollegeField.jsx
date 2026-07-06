import SearchableSelect from "../core/SearchableSelect";
import { collegeDescription, collegeLabel, isOtherCollegeOption } from "../../utils/collegeFormUtils";
import { BANNER_WARNING, FORM_LABEL } from "../../styles/ui";
import { DetailsFieldError, detailsInputClass } from "./detailsFormUtils";

export default function DetailsCollegeField({
  idPrefix = "",
  displayValue,
  onChange,
  onFocus,
  onBlur,
  fetchOptions,
  isOther,
  otherName,
  onOtherNameChange,
  fieldErrors = {},
  tip = null,
  showTip = false,
}) {
  const collegeInputId = idPrefix ? `${idPrefix}-college-input` : "college-input";
  const otherInputId = idPrefix ? `${idPrefix}-college-other-input` : "college-other-input";
  const collegeErrorId = idPrefix ? `${idPrefix}-college-error` : "college-error";
  const otherErrorId = idPrefix ? `${idPrefix}-college-other-error` : "college-other-error";

  return (
    <div
      className={`details-form__field details-form__college-wrap${fieldErrors.college || fieldErrors.collegeOther ? " details-form__control--invalid" : ""}`}
    >
      <label htmlFor={collegeInputId} className={FORM_LABEL}>
        College <span className="text-red-500">*</span>
      </label>

      {showTip && tip ? (
        <div className="details-form__college-tip">
          <div className={`${BANNER_WARNING} relative shadow-lg`}>
            {tip}
            <span className="absolute left-6 top-full -mt-1.5 h-3 w-3 rotate-45 border-b border-r border-amber-200 bg-amber-50" />
          </div>
        </div>
      ) : null}

      <SearchableSelect
        id={collegeInputId}
        displayValue={displayValue}
        onChange={onChange}
        onFocus={onFocus}
        onBlur={onBlur}
        fetchOptions={fetchOptions}
        getOptionKey={(college) => college.id}
        getOptionLabel={collegeLabel}
        getOptionDescription={(college) =>
          isOtherCollegeOption(college) ? "Type your college name below" : collegeDescription(college)
        }
        placeholder="Search by college name, short name, city or KEA code"
        selectionAsPlaceholder
        className="mt-1"
      />
      <DetailsFieldError id={collegeErrorId} message={fieldErrors.college} />

      {isOther ? (
        <div className="details-form__other-college">
          <label htmlFor={otherInputId} className={FORM_LABEL}>
            Your college name <span className="text-red-500">*</span>
          </label>
          <input
            id={otherInputId}
            type="text"
            value={otherName}
            onChange={(e) => onOtherNameChange(e.target.value)}
            placeholder="e.g. ABC Institute of Technology, Bengaluru"
            autoComplete="organization"
            aria-invalid={Boolean(fieldErrors.collegeOther)}
            aria-describedby={fieldErrors.collegeOther ? otherErrorId : undefined}
            className={detailsInputClass(fieldErrors.collegeOther)}
          />
          <DetailsFieldError id={otherErrorId} message={fieldErrors.collegeOther} />
        </div>
      ) : null}
    </div>
  );
}
