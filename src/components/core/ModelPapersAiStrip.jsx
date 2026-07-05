import { SparkleIcon } from "../icons";

export default function ModelPapersAiStrip() {
  return (
    <p className="model-papers-panel__ai-strip">
      <SparkleIcon className="model-papers-panel__ai-sparkle" />
      <span>
        All four AI models —{" "}
        <span className="model-papers-panel__ai-models">Claude, Gemini, Sonnet &amp; Manus AI</span> — worked
        together to analyse patterns and draft these papers. You get the consensus of every model, not just one.
      </span>
    </p>
  );
}
