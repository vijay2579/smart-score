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
