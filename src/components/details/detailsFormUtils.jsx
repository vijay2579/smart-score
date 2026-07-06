import { FORM_INPUT } from "../../styles/ui";

export function DetailsFieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="details-form__field-error" role="alert">
      {message}
    </p>
  );
}

export function detailsInputClass(hasError, extra = "") {
  return `${FORM_INPUT} mt-1${hasError ? " details-form__input--invalid" : ""}${extra ? ` ${extra}` : ""}`;
}

function validatePersonalFields({ firstName, lastName, phone }) {
  const errors = {};
  if (!firstName.trim()) errors.firstName = "First name is required.";
  if (!lastName.trim()) errors.lastName = "Last name is required.";
  if (!phone.trim()) errors.phone = "Phone number is required.";
  else if (!/^\d{10}$/.test(phone.trim())) errors.phone = "Enter a 10-digit phone number.";
  return errors;
}

function validateCollegeFields({ collegeIsOther, collegeId, collegeOtherName }) {
  const errors = {};
  if (collegeIsOther) {
    if (!collegeOtherName.trim()) errors.collegeOther = "Enter your college name.";
  } else if (!collegeId) {
    errors.college = "Select your college.";
  }
  return errors;
}

function validateAcademicFields({ universityId, programId, branchId }) {
  const errors = {};
  if (!universityId) errors.university = "Select your university.";
  if (!programId) errors.program = "Select your program.";
  if (!branchId) errors.branch = "Select your branch.";
  return errors;
}

export function validateStudentDetailsFields({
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
}) {
  return {
    ...validatePersonalFields({ firstName, lastName, phone }),
    ...validateCollegeFields({ collegeIsOther, collegeId, collegeOtherName }),
    ...validateAcademicFields({ universityId, programId, branchId }),
    ...(!currentSem ? { currentSem: "Select your current semester." } : {}),
  };
}

export function validateLecturerDetailsFields({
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
}) {
  return {
    ...validatePersonalFields({ firstName, lastName, phone }),
    ...validateCollegeFields({
      collegeIsOther: lecturerCollegeIsOther,
      collegeId: lecturerCollegeId,
      collegeOtherName: lecturerCollegeOtherName,
    }),
    ...validateAcademicFields({
      universityId: lecturerUniversityId,
      programId: lecturerProgramId,
      branchId: lecturerBranchId,
    }),
    ...(selectedSubjectIds.length === 0
      ? { subjects: "Select at least one subject specialization." }
      : {}),
  };
}
