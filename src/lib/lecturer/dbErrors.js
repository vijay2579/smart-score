/** PostgREST / Supabase errors when 03_lecturer_system.sql has not been applied. */
export function isMissingLecturerSchemaError(error) {
  const message = `${error?.message ?? ""} ${error?.details ?? ""} ${error?.code ?? ""}`.toLowerCase();
  const lecturerTable =
    message.includes("lecturers") ||
    message.includes("lecturer_settings") ||
    message.includes("lecturer_subject") ||
    message.includes("published_answers_for_full_access") ||
    message.includes("lecturer-answer-images");

  return (
    (message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("pgrst205") ||
      message.includes("pgrst204")) &&
    lecturerTable
  );
}

export function lecturerDbErrorMessage(error) {
  const message = `${error?.message ?? ""} ${error?.details ?? ""}`.trim();

  if (message.toLowerCase().includes("answer not found or cannot be revised")) {
    return "This answer can no longer be revised. It may have already been published or rejected.";
  }

  const lower = message.toLowerCase();

  if (lower.includes("published_answers_for_full_access")) {
    return (
      "The lecturer settings table is missing the published_answers_for_full_access column. " +
      "Run this in Supabase SQL Editor: " +
      "ALTER TABLE public.lecturer_settings ADD COLUMN IF NOT EXISTS published_answers_for_full_access SMALLINT NOT NULL DEFAULT 10; " +
      "NOTIFY pgrst, 'reload schema';"
    );
  }

  if (isMissingLecturerSchemaError(error)) {
    return (
      "Lecturer tables are not set up on this database yet. " +
      "Run supabase/schema/03_lecturer_system.sql in the Supabase SQL Editor, " +
      "then reload the API schema cache (NOTIFY pgrst, 'reload schema'; or Project Settings → API → Reload)."
    );
  }
  return error?.message ?? "Something went wrong.";
}

export function isMissingLecturerImageBucketError(error) {
  const message = `${error?.message ?? ""} ${error?.error ?? ""} ${error?.statusCode ?? ""}`.toLowerCase();
  return message.includes("bucket not found") && message.includes("lecturer-answer-images");
}

export function lecturerImageBucketSetupMessage() {
  return (
    "The lecturer-answer-images storage bucket is missing. " +
    "In Supabase → SQL Editor, run the Storage section at the end of supabase/schema/03_lecturer_system.sql " +
    "(from “Storage: lecturer answer images” through the storage policies), then try the upload again."
  );
}

export function formatLecturerImageUploadError(error) {
  if (isMissingLecturerImageBucketError(error)) {
    return lecturerImageBucketSetupMessage();
  }

  const message = `${error?.message ?? ""}`.toLowerCase();
  if (message.includes("bucket not found")) {
    return lecturerImageBucketSetupMessage();
  }

  if (message.includes("row-level security") || message.includes("policy")) {
    return "Image upload denied. Your account must be a verified, active lecturer to upload images.";
  }

  return error?.message || "Couldn't upload image.";
}
