import MultiSelectFilter from "../core/MultiSelectFilter";
import { FORM_LABEL } from "../../styles/ui";
import { DetailsFieldError } from "./detailsFormUtils";

export default function DetailsSubjectMultiSelect({
  idPrefix = "lecturer",
  branchId,
  subjectOptions = [],
  selectedIds,
  onChange,
  onSearch,
  onOpen,
  loading = false,
  loadError = "",
  fieldErrors = {},
  label = "Subject specializations",
}) {
  return (
    <div className="details-form__field">
      <span className={FORM_LABEL}>
        {label} <span className="text-red-500">*</span>
      </span>
      <div
        className={`details-form__subject-select mt-1${fieldErrors.subjects ? " details-form__control--invalid" : ""}`}
      >
        <MultiSelectFilter
          label={
            branchId
              ? selectedIds.length > 0
                ? `${selectedIds.length} subjects selected`
                : "Choose specialized subjects"
              : "Select branch first"
          }
          options={subjectOptions.map((subject) => ({
            value: subject.id,
            label: subject.canonical_name ?? subject.full_name,
          }))}
          selected={selectedIds}
          onChange={onChange}
          onQueryChange={onSearch}
          onOpen={onOpen}
          showSearch
          accent="topic"
          searchPlaceholder="Search subjects…"
          loading={loading}
          disabled={!branchId}
        />
      </div>
      <DetailsFieldError id={`${idPrefix}-subjects-error`} message={fieldErrors.subjects} />
      {branchId && loadError ? (
        <DetailsFieldError id={`${idPrefix}-subjects-load-error`} message={loadError} />
      ) : null}
    </div>
  );
}
