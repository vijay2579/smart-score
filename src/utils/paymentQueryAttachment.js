import { supabase } from "./supabase";

export const PAYMENT_QUERY_ATTACHMENT_MAX_BYTES = 3 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function validatePaymentQueryAttachment(file) {
  if (!file) return null;

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return "Upload a PDF or image file (JPG, PNG, WebP, or GIF).";
  }

  if (file.size > PAYMENT_QUERY_ATTACHMENT_MAX_BYTES) {
    return "File must be smaller than 3 MB.";
  }

  return null;
}

export async function uploadPaymentQueryAttachment(_userId, file) {
  const validationError = validatePaymentQueryAttachment(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const formData = new FormData();
  formData.append("file", file);

  const { data, error } = await supabase.functions.invoke("upload-payment-query-attachment", {
    body: formData,
  });

  if (error) throw new Error(error.message ?? "Could not upload attachment.");
  if (data?.error) throw new Error(data.error);
  if (!data?.path) throw new Error("Upload did not return a file path.");

  return data.path;
}

export async function createPaymentQueryAttachmentUrl(path, _expiresIn = 3600) {
  if (!path) return null;

  const { data, error } = await supabase.functions.invoke("get-payment-query-attachment-url", {
    body: { path },
  });

  if (error) throw new Error(error.message ?? "Could not open attachment.");
  if (data?.error) throw new Error(data.error);

  return data?.signedUrl ?? null;
}

export function paymentQueryAttachmentFileName(path) {
  return path?.split("/").pop() ?? "attachment";
}

export function isPaymentQueryAttachmentPdf(path) {
  return /\.pdf$/i.test(path ?? "");
}
