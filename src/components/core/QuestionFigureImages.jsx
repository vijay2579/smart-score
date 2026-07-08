import { useEffect, useState } from "react";
import { getQuestionFigureSources, visualTypeLabel } from "../../utils/questionFigures";
import { renderPdfFigureCrop } from "../../utils/renderPdfFigureCrop";
import Loader from "./Loader";
import "../../styles/core/QuestionFigureImages.scss";

function StoredFigure({ image, size }) {
  const [failed, setFailed] = useState(false);
  const label = image.alt || visualTypeLabel(image.type);

  if (failed) return null;

  return (
    <figure className={`question-figure question-figure--${size}`}>
      {label && <figcaption className="question-figure__caption">{label}</figcaption>}
      <img
        src={image.url}
        alt={label || "Question figure"}
        className="question-figure__img"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </figure>
  );
}

function PdfCropFigure({ visual, pdfUrl, size }) {
  const [src, setSrc] = useState(null);
  const [status, setStatus] = useState("loading");
  const label = visual.description || visualTypeLabel(visual.type);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setStatus("loading");
      try {
        const dataUrl = await renderPdfFigureCrop(pdfUrl, visual.page, visual.box_2d, 2);
        if (cancelled) return;
        if (dataUrl) {
          setSrc(dataUrl);
          setStatus("ready");
        } else {
          setStatus("error");
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [visual.page, visual.box_2d, pdfUrl]);

  if (status === "loading") {
    return (
      <div className={`question-figure question-figure--${size} question-figure--loading`}>
        <Loader label={`Loading ${label.toLowerCase()}…`} />
      </div>
    );
  }

  if (status === "error" || !src) return null;

  return (
    <figure className={`question-figure question-figure--${size}`}>
      <figcaption className="question-figure__caption">{label}</figcaption>
      <img src={src} alt={label} className="question-figure__img" />
    </figure>
  );
}

export default function QuestionFigureImages({ content, pdfUrl, size = "sm" }) {
  const { storedImages, pdfVisuals } = getQuestionFigureSources(content);

  if (storedImages.length === 0 && pdfVisuals.length === 0) return null;

  return (
    <div className="question-figure-list">
      {storedImages.map((image, index) => (
        <StoredFigure key={image.url || index} image={image} size={size} />
      ))}
      {pdfUrl &&
        pdfVisuals.map((visual, index) => (
          <PdfCropFigure
            key={`${visual.page}-${visual.box_2d.join("-")}-${index}`}
            visual={visual}
            pdfUrl={pdfUrl}
            size={size}
          />
        ))}
    </div>
  );
}
