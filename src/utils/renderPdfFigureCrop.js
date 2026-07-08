import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { expandBox2d } from "./questionFigures";

GlobalWorkerOptions.workerSrc = workerSrc;

const pdfCache = new Map();
const cropCache = new Map();

function cacheKey(pdfUrl, page, box2d, scale) {
  return `${pdfUrl}|${page}|${box2d.join(",")}|${scale}`;
}

async function loadPdf(pdfUrl) {
  if (!pdfCache.has(pdfUrl)) {
    pdfCache.set(
      pdfUrl,
      getDocument({ url: pdfUrl }).promise.catch((err) => {
        pdfCache.delete(pdfUrl);
        throw err;
      }),
    );
  }
  return pdfCache.get(pdfUrl);
}

/** Render a normalized Gemini box_2d crop from a PDF page as a PNG data URL. */
export async function renderPdfFigureCrop(pdfUrl, pageNumber, box2d, scale = 2) {
  if (!pdfUrl || !pageNumber || !Array.isArray(box2d) || box2d.length !== 4) {
    return null;
  }

  const expandedBox = expandBox2d(box2d) ?? box2d;
  const key = cacheKey(pdfUrl, pageNumber, expandedBox, scale);
  if (cropCache.has(key)) return cropCache.get(key);

  const task = (async () => {
    const pdf = await loadPdf(pdfUrl);
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({
      canvasContext: canvas.getContext("2d"),
      viewport,
      canvas,
    }).promise;

    const [ymin, xmin, ymax, xmax] = expandedBox.map(Number);
    const x = Math.floor((xmin / 1000) * viewport.width);
    const y = Math.floor((ymin / 1000) * viewport.height);
    const w = Math.max(1, Math.floor(((xmax - xmin) / 1000) * viewport.width));
    const h = Math.max(1, Math.floor(((ymax - ymin) / 1000) * viewport.height));

    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = w;
    cropCanvas.height = h;
    cropCanvas.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, w, h);

    return cropCanvas.toDataURL("image/png");
  })();

  cropCache.set(key, task);
  return task;
}
