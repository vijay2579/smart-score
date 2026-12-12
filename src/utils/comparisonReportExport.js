import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

const MAX_CANVAS_WIDTH = 10000;
const MAX_CANVAS_HEIGHT = 28000;
const MAX_CANVAS_PIXELS = 16_000_000;
const PDF_PAGE_WIDTH = 595.28;
const PDF_PAGE_HEIGHT = 841.89;
const PDF_MARGIN = 28;

function parseCssNumber(value, unit = "") {
  const normalized = value.trim().toLowerCase();
  if (normalized === "none") return 0;
  if (unit === "percent" && normalized.endsWith("%")) return Number.parseFloat(normalized) / 100;
  if (unit === "hue") {
	const number = Number.parseFloat(normalized);
	if (normalized.endsWith("turn")) return number * 360;
	if (normalized.endsWith("rad")) return number * (180 / Math.PI);
	return number;
  }
  return Number.parseFloat(normalized);
}

function oklchToRgb(value) {
  const [channels, alphaValue] = value.split(/\s*\/\s*/);
  const components = channels.trim().split(/\s+/);
  if (components.length !== 3) return null;

  const lightness = parseCssNumber(components[0], "percent");
  const chroma = parseCssNumber(components[1]);
  const hue = parseCssNumber(components[2], "hue") * (Math.PI / 180);
  const alpha = alphaValue === undefined ? 1 : parseCssNumber(alphaValue, "percent");
  if (![lightness, chroma, hue, alpha].every(Number.isFinite)) return null;

  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const fy = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const fx = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const fz = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const x = 1.2268798734 * fx - 0.5578149966 * fy + 0.2813910502 * fz;
  const y = -0.0405757626 * fx + 1.1122868294 * fy - 0.0717110667 * fz;
  const z = -0.0763729497 * fx - 0.4214933239 * fy + 1.5869240244 * fz;
  const toSrgb = (channel) => {
	const linear = Math.max(0, Math.min(1, channel));
	const encoded = linear <= 0.0031308 ? linear * 12.92 : 1.055 * (linear ** (1 / 2.4)) - 0.055;
	return Math.round(encoded * 255);
  };
  const rgb = [
	toSrgb(3.240989941 * x - 1.537383178 * y - 0.49861076 * z),
	toSrgb(-0.969243636 * x + 1.875967502 * y + 0.041555058 * z),
	toSrgb(0.05563008 * x - 0.203976959 * y + 1.056971514 * z),
  ];
  return alpha < 1 ? `rgba(${rgb.join(", ")}, ${Math.max(0, Math.min(1, alpha))})` : `rgb(${rgb.join(", ")})`;
}

function replaceOklchColors(value) {
  return value.replace(/oklch\(([^()]*)\)/gi, (color, components) => oklchToRgb(components) || color);
}

function sanitizeCssRules(rules) {
  for (const rule of rules) {
	if (rule.style) {
	  for (let index = 0; index < rule.style.length; index += 1) {
		const property = rule.style[index];
		const value = rule.style.getPropertyValue(property);
		const sanitizedValue = replaceOklchColors(value);
		if (sanitizedValue !== value) rule.style.setProperty(property, sanitizedValue, rule.style.getPropertyPriority(property));
	  }
	}
	if (rule.cssRules) sanitizeCssRules(rule.cssRules);
  }
}

function sanitizeCloneColors(clonedDocument) {
  clonedDocument.querySelectorAll("[style]").forEach((element) => {
	for (let index = 0; index < element.style.length; index += 1) {
	  const property = element.style[index];
	  const value = element.style.getPropertyValue(property);
	  const sanitizedValue = replaceOklchColors(value);
	  if (sanitizedValue !== value) element.style.setProperty(property, sanitizedValue, element.style.getPropertyPriority(property));
	}
  });

  for (const styleSheet of clonedDocument.styleSheets) {
	try {
	  sanitizeCssRules(styleSheet.cssRules);
	} catch {
	  // Cross-origin stylesheets are not readable; local styles and inline styles are sanitized above.
	}
  }
}

function downloadBlob(blob, filename) {
  if (!(blob instanceof Blob) || blob.size === 0) {
    throw new Error("The comparison image could not be generated. Please try again.");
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
  const captureElement = format === "image" ? document.documentElement : element;
  const bounds = captureElement.getBoundingClientRect();
  const width = Math.ceil(Math.max(captureElement.scrollWidth, bounds.width));
  const height = Math.ceil(Math.max(captureElement.scrollHeight, bounds.height));
  if (width <= 0 || height <= 0) throw new Error("The comparison page has no visible content to capture.");
  const pixelBudgetScale = Math.sqrt(MAX_CANVAS_PIXELS / (width * height));
  const scale = Math.min(2, MAX_CANVAS_WIDTH / width, MAX_CANVAS_HEIGHT / height, pixelBudgetScale);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error("The comparison page is too large to capture as an image.");
  const canvas = await html2canvas(captureElement, {
	backgroundColor: "#ffffff",
	logging: false,
	scale,
	useCORS: true,
	width,
	height,
	windowWidth: document.documentElement.clientWidth,
	windowHeight: window.innerHeight,
	scrollX: 0,
	scrollY: 0,
	onclone: (clonedDocument) => {
	  sanitizeCloneColors(clonedDocument);
	  if (format !== "image") {
		clonedDocument.querySelectorAll("[data-comparison-export-ignore]").forEach((item) => item.remove());
	  }
	},
  });

  try {
	if (format === "image") {
	  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
	  if (!blob) throw new Error("Could not create the comparison report image.");
	  downloadBlob(blob, `${filename}.png`);
	  return;
	}

	createPdfFromCanvas(canvas).save(`${filename}.pdf`);
  } finally {
	canvas.width = 0;
	canvas.height = 0;
  }
}
