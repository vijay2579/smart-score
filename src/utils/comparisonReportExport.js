import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

const MAX_CANVAS_WIDTH = 10000;
const MAX_CANVAS_HEIGHT = 28000;
const MAX_CANVAS_PIXELS = 16_000_000;
const PDF_PAGE_WIDTH = 595.28;
const PDF_PAGE_HEIGHT = 841.89;
const PDF_MARGIN = 28;

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createPdfFromCanvas(canvas) {
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const contentWidth = PDF_PAGE_WIDTH - PDF_MARGIN * 2;
  const contentHeight = PDF_PAGE_HEIGHT - PDF_MARGIN * 2;
  const sourcePageHeight = Math.floor((canvas.width * contentHeight) / contentWidth);
  const pageCanvas = document.createElement("canvas");
  pageCanvas.width = canvas.width;
  const context = pageCanvas.getContext("2d");
  if (!context) throw new Error("Could not prepare the comparison report PDF.");

  const pageCount = Math.ceil(canvas.height / sourcePageHeight);
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
	const sourceY = pageIndex * sourcePageHeight;
	const sliceHeight = Math.min(sourcePageHeight, canvas.height - sourceY);
	pageCanvas.height = sliceHeight;
	context.clearRect(0, 0, pageCanvas.width, pageCanvas.height);
	context.drawImage(canvas, 0, sourceY, canvas.width, sliceHeight, 0, 0, pageCanvas.width, sliceHeight);

	if (pageIndex > 0) doc.addPage();
	const imageHeight = (sliceHeight / canvas.width) * contentWidth;
	doc.setFont("helvetica", "bold");
	doc.setFontSize(8);
	doc.setTextColor(71, 85, 105);
	doc.text("SMART SCORE · QUESTION PAPER COMPARISON", PDF_MARGIN, 17);
	doc.text(`${pageIndex + 1} / ${pageCount}`, PDF_PAGE_WIDTH - PDF_MARGIN, 17, { align: "right" });
	doc.addImage(pageCanvas.toDataURL("image/png"), "PNG", PDF_MARGIN, 26, contentWidth, imageHeight, undefined, "FAST");
	doc.setFont("helvetica", "normal");
	doc.setFontSize(8);
	doc.textWithLink("smart-score.in", PDF_PAGE_WIDTH - PDF_MARGIN, PDF_PAGE_HEIGHT - 12, {
	  url: "https://smart-score.in",
	  align: "right",
	});
  }
  pageCanvas.width = 0;
  pageCanvas.height = 0;
  return doc;
}

export async function downloadComparisonReport(element, format, filename) {
  if (!element) throw new Error("The comparison report is not ready to export.");
  if (format !== "image" && format !== "pdf") throw new Error("Choose PNG image or PDF format.");

  await document.fonts?.ready;
  const width = element.scrollWidth;
  const height = element.scrollHeight;
  if (width <= 0 || height <= 0) throw new Error("The comparison report has no visible content to download.");
  const pixelBudgetScale = Math.sqrt(MAX_CANVAS_PIXELS / (width * height));
  const scale = Math.min(2, MAX_CANVAS_WIDTH / width, MAX_CANVAS_HEIGHT / height, pixelBudgetScale);
  const canvas = await html2canvas(element, {
	backgroundColor: "#ffffff",
	logging: false,
	scale,
	useCORS: true,
	width,
	height,
	windowWidth: Math.max(document.documentElement.clientWidth, width),
	windowHeight: Math.max(document.documentElement.clientHeight, height),
	scrollX: 0,
	scrollY: 0,
	onclone: (clonedDocument) => {
	  clonedDocument.querySelectorAll("[data-comparison-export-ignore]").forEach((item) => item.remove());
	},
  });

  if (format === "image") {
	const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
	if (!blob) throw new Error("Could not create the comparison report image.");
	downloadBlob(blob, `${filename}.png`);
	canvas.width = 0;
	canvas.height = 0;
	return;
  }

  createPdfFromCanvas(canvas).save(`${filename}.pdf`);
  canvas.width = 0;
  canvas.height = 0;
}
