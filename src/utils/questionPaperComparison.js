import { jsPDF } from "jspdf";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerSrc;

export const MAX_COMPARISON_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_COMPARISON_PDF_PAGES = 8;
const SUPPORTED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_RENDER_WIDTH = 1600;

export function validateQuestionPaperFile(file) {
  if (!file) return "Choose a PDF or image of a question paper.";
  if (!SUPPORTED_TYPES.has(file.type)) return "Upload a PDF, JPG, PNG, or WebP question paper.";
  if (file.size > MAX_COMPARISON_FILE_BYTES) return "The file is larger than 5 MB. Choose a smaller question paper.";
  if (file.size === 0) return "The selected file is empty.";
  return "";
}

export async function getQuestionPaperPageCount(file) {
  const loadingTask = getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await loadingTask.promise;
    return pdf.numPages;
  } finally {
    await loadingTask.destroy();
  }
}

function getPageMatches(matches, pageNumber) {
  return matches.filter((match) => Number(match.pageNumber) === pageNumber && match.bounds);
}

function drawMatchMarkers(doc, matches, pageWidth, pageHeight, paperFrame) {
  for (const [index, match] of matches.entries()) {
	const bounds = match.bounds;
	const x = paperFrame.x + (Math.max(0, Math.min(1000, Number(bounds.x) || 0)) / 1000) * paperFrame.width;
	const y = paperFrame.y + (Math.max(0, Math.min(1000, Number(bounds.y) || 0)) / 1000) * paperFrame.height;
	const width = (Math.max(0, Math.min(1000 - bounds.x, Number(bounds.width) || 0)) / 1000) * paperFrame.width;
	const height = (Math.max(0, Math.min(1000 - bounds.y, Number(bounds.height) || 0)) / 1000) * paperFrame.height;
	if (width <= 0 || height <= 0) continue;

	const label = `PREDICTED · ${match.paperQuestionLabel || index + 1}`.slice(0, 32);
	doc.setFont("helvetica", "bold");
	doc.setFontSize(8);
	const labelWidth = Math.min(Math.max(doc.getTextWidth(label), 78), paperFrame.width - 4);
	const labelX = Math.min(Math.max(paperFrame.x + 2, x), paperFrame.x + paperFrame.width - labelWidth - 2);
	const labelY = y >= paperFrame.y + 20 ? y - 5 : y + height + 11;
	doc.setTextColor(71, 85, 105);
	doc.text(label, labelX, labelY);
  }
}

function canvasToPdfPage(doc, canvas, pageWidth, pageHeight, matches, pageNumber, coveredMarks, paperName) {
  const image = canvas.toDataURL("image/jpeg", 0.9);
  const outputHeight = pageHeight + 54;
  const frame = {
	x: 16,
	y: 34,
	width: pageWidth - 32,
	height: pageHeight - 22,
  };
  if (!doc) {
	doc = new jsPDF({ unit: "pt", format: [pageWidth, outputHeight], compress: true });
  } else {
	doc.addPage([pageWidth, outputHeight], pageWidth > pageHeight ? "landscape" : "portrait");
  }

  doc.setFillColor(4, 120, 87);
  doc.rect(0, 0, pageWidth, 27, "F");
  doc.setFont("helvetica", "bold");
  const headerTitle = `SMART SCORE · ${paperName} QUESTION PAPER COMPARISON`;
  const headerMaxWidth = pageWidth - 48;
  doc.setFontSize(9);
  doc.setFontSize(Math.min(9, Math.max(6, (9 * headerMaxWidth) / doc.getTextWidth(headerTitle))));
  doc.setTextColor(255, 255, 255);
  doc.text(headerTitle, 16, 17);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`PAGE ${pageNumber}`, pageWidth - 16, 17, { align: "right" });

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(frame.x - 3, frame.y - 3, frame.width + 6, frame.height + 6, 3, 3, "F");
  doc.addImage(image, "JPEG", frame.x, frame.y, frame.width, frame.height, undefined, "FAST");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(Math.min(24, Math.max(14, pageWidth / 28)));
  doc.setTextColor(5, 150, 105);
  doc.setGState(doc.GState({ opacity: 0.16 }));
  doc.text(`SMART-SCORE.IN  ·  ${coveredMarks} MARKS COVERED`, pageWidth / 2, pageHeight / 2, {
    align: "center",
    angle: -32,
  });
  doc.setGState(doc.GState({ opacity: 1 }));
  drawMatchMarkers(doc, getPageMatches(matches, pageNumber), pageWidth, pageHeight, frame);

  doc.setFillColor(236, 253, 245);
  doc.rect(0, pageHeight + 34, pageWidth, 20, "F");
  doc.setFillColor(5, 150, 105);
  doc.circle(18, pageHeight + 44, 3, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(4, 120, 87);
  doc.text("PREDICTED MATCH", 27, pageHeight + 47);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text("Green outlines mark questions found in your prediction report.", 112, pageHeight + 47);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(4, 120, 87);
  doc.textWithLink("smart-score.in", pageWidth - 16, pageHeight + 47, {
    url: "https://smart-score.in",
    align: "right",
  });
  return doc;
}

async function createFromPdf(file, matches, coveredMarks, paperName) {
  const loadingTask = getDocument({ data: await file.arrayBuffer() });
  let doc = null;
  try {
	const pdf = await loadingTask.promise;
	if (pdf.numPages > MAX_COMPARISON_PDF_PAGES) {
	  throw new Error(`This PDF has ${pdf.numPages} pages. Upload a paper with ${MAX_COMPARISON_PDF_PAGES} pages or fewer.`);
	}

	for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
	  const page = await pdf.getPage(pageNumber);
	  const baseViewport = page.getViewport({ scale: 1 });
	  const scale = Math.min(1.5, MAX_RENDER_WIDTH / baseViewport.width);
	  const viewport = page.getViewport({ scale });
	  const canvas = document.createElement("canvas");
	  canvas.width = Math.ceil(viewport.width);
	  canvas.height = Math.ceil(viewport.height);
	  const context = canvas.getContext("2d");
	  if (!context) throw new Error("Could not render a page from this PDF.");

	  await page.render({ canvasContext: context, viewport, canvas }).promise;
	  doc = canvasToPdfPage(doc, canvas, baseViewport.width * 0.75, baseViewport.height * 0.75, matches, pageNumber, coveredMarks, paperName);
	  canvas.width = 0;
	  canvas.height = 0;
	  page.cleanup();
	}
  } finally {
	await loadingTask.destroy();
  }
  return doc;
}

function loadImage(file) {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
	const image = new Image();
	image.onload = () => resolve({ image, url });
	image.onerror = () => {
	  URL.revokeObjectURL(url);
	  reject(new Error("Could not open this image. Try a JPG, PNG, or WebP file."));
	};
	image.src = url;
  });
}

async function createFromImage(file, matches, coveredMarks, paperName) {
  const { image, url } = await loadImage(file);
  try {
	const scale = Math.min(1, MAX_RENDER_WIDTH / image.naturalWidth);
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
	canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Could not render the uploaded image.");
	context.fillStyle = "#fff";
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	return canvasToPdfPage(null, canvas, canvas.width * 0.75, canvas.height * 0.75, matches, 1, coveredMarks, paperName);
  } finally {
	URL.revokeObjectURL(url);
  }
}

export async function downloadAnnotatedQuestionPaper(file, matches = [], coveredMarks = 0) {
  const validationError = validateQuestionPaperFile(file);
  if (validationError) throw new Error(validationError);

  const paperName = file.name
	.replace(/\.[^.]+$/, "")
	.replace(/[_-]+/g, " ")
	.replace(/\s+/g, " ")
	.trim()
	.slice(0, 36) || "Question Paper";
  const doc = file.type === "application/pdf"
	? await createFromPdf(file, matches, coveredMarks, paperName)
	: await createFromImage(file, matches, coveredMarks, paperName);
  if (!doc) throw new Error("No pages were available to export.");

  doc.save("Internet-of-Things-Target-High-Repeat-Modules-and-Bridge-Uncovered-Syllabus-Gaps (8).pdf");
}
