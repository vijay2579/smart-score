export function createPdfBlob(pdfDocument) {
  const data = pdfDocument.output("arraybuffer");
  const bytes = new Uint8Array(data);
  const header = new TextDecoder().decode(bytes.subarray(0, 5));
  const trailer = new TextDecoder().decode(bytes.subarray(Math.max(0, bytes.length - 1024)));

  if (bytes.length < 100 || header !== "%PDF-" || !trailer.includes("%%EOF")) {
    throw new Error("The comparison PDF could not be generated correctly. Please try again.");
  }

  return new Blob([data], { type: "application/pdf" });
}

export function prepareBlobDownload(filename, mimeType) {
  if (typeof window.showSaveFilePicker !== "function") return null;

  const extension = filename.split(".").pop() || "pdf";
  let saveHandle;
  try {
	saveHandle = window.showSaveFilePicker({
	  suggestedName: filename,
	  types: [{
		description: `${extension.toUpperCase()} file`,
		accept: { [mimeType]: [`.${extension}`] },
	  }],
	}).then(
	  (handle) => ({ handle }),
	  (error) => ({ error }),
	);
  } catch {
	return null;
  }

  return async (blob) => {
	if (!(blob instanceof Blob) || blob.size === 0) {
	  throw new Error("The generated download is empty. Please try again.");
	}
	const result = await saveHandle;
	if (result.error) throw result.error;
	const writable = await result.handle.createWritable();
	try {
	  await writable.write(blob);
	} catch (error) {
	  await writable.abort();
	  throw error;
	}
	await writable.close();
  };
}

export function downloadBlob(blob, filename) {
  if (!(blob instanceof Blob) || blob.size === 0) {
	throw new Error("The downloaded file is empty or unavailable.");
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** True for phones/tablets and Android WebViews (in-app browsers). */
export function isMobileBrowser() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const touch = typeof window !== "undefined" && (navigator.maxTouchPoints || 0) > 1;
  return /Android|iPhone|iPad|iPod|Mobile|; wv\)/i.test(ua) || (touch && /Macintosh/.test(ua));
}

export function pdfBlobUrl(pdfDocument) {
  return URL.createObjectURL(createPdfBlob(pdfDocument));
}

/**
 * Save a Blob on any device.
 *  1. Mobile: Android/iOS share sheet with the file (save to Files/Drive/WhatsApp).
 *  2. Desktop Chrome/Edge: native "Save as" picker.
 *  3. Otherwise: classic download link.
 * Returns "shared" | "saved" | "downloaded" | "cancelled".
 */
export async function saveFile(blob, filename) {
  if (!(blob instanceof Blob) || blob.size === 0) {
    throw new Error("The generated file is empty. Please try again.");
  }
  const file = new File([blob], filename, { type: blob.type || "application/pdf" });

  if (isMobileBrowser() && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file], title: filename });
      return "shared";
    } catch (error) {
      if (error && error.name === "AbortError") return "cancelled";
      // NotAllowedError / TypeError (in-app browser): fall through to download.
    }
  }

  const picker = prepareBlobDownload(filename, blob.type || "application/pdf");
  if (picker) {
    try {
      await picker(blob);
      return "saved";
    } catch (error) {
      if (error && error.name === "AbortError") return "cancelled";
      // Fall through to the classic download.
    }
  }

  downloadBlob(blob, filename);
  return "downloaded";
}
