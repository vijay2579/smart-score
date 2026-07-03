function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
    </svg>
  );
}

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
