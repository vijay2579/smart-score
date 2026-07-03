import ModelPapersAiStrip from "./ModelPapersAiStrip";
import "../../styles/core/ModelPapersPanel.scss";

export default function ModelPapersPanel({ children }) {
  return (
    <section className="model-papers-panel" aria-label="Model question papers">
      <ModelPapersAiStrip />
      <div className="model-papers-panel__body">{children}</div>
    </section>
  );
}
