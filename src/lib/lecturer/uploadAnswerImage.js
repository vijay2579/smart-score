import { supabase } from "../../utils/supabase";
import { formatLecturerImageUploadError } from "./dbErrors";

export const LECTURER_ANSWER_IMAGE_BUCKET = "lecturer-answer-images";
export const LECTURER_ANSWER_IMAGE_MAX_BYTES = 1024 * 1024;

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function extensionForType(type) {
  switch (type) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "jpg";
  }
}

export function validateLecturerAnswerImageFile(file) {
  if (!file) return "Choose an image file.";
  if (!ALLOWED_TYPES.has(file.type)) return "Use JPEG, PNG, WebP, or GIF.";
  if (file.size > LECTURER_ANSWER_IMAGE_MAX_BYTES) return "Image must be smaller than 1 MB.";
  return null;
}

export async function uploadLecturerAnswerImage(file, userId) {
  const validationError = validateLecturerAnswerImageFile(file);
  if (validationError) throw new Error(validationError);
  if (!userId) throw new Error("Not signed in.");

  const ext = extensionForType(file.type);
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(LECTURER_ANSWER_IMAGE_BUCKET).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type,
  });

  if (error) {
    throw new Error(formatLecturerImageUploadError(error));
  }

  const { data } = supabase.storage.from(LECTURER_ANSWER_IMAGE_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
