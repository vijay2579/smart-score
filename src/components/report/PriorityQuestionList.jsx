import { formatStudyMinutes, priorityTierMeta } from "../../utils/questionSetAnalytics";
import { replaceQuestionIdsInText } from "../../utils/questionContent";

export default function PriorityQuestionList({ tier, items, questionLabels }) {
  const meta = priorityTierMeta(tier);
  if (items.length === 0) return null;

  return (
    <section
      className={`qs-report__priority qs-report__priority--${tier}`}
      aria-label={meta.label}
    >
      <header className="qs-report__priority-head">
        <h3 className="qs-report__priority-title">{meta.label}</h3>
        <span className="qs-report__priority-count">
          {items.length} Q · {formatStudyMinutes(items.reduce((s, q) => s + q.studyMinutes, 0))}
        </span>
      </header>
      <p className="qs-report__priority-hint">{meta.hint}</p>
      <div className="qs-report__priority-scroll">
        <ol className="qs-report__priority-questions">
          {items.map((item, index) => {
            const reason = replaceQuestionIdsInText(item.reason, questionLabels);
            return (
              <li key={item.id} className="qs-report__priority-q">
                <div className="qs-report__priority-q-top">
                  <span className="qs-report__priority-q-rank">{index + 1}</span>
                  <span className="qs-report__priority-q-marks">{item.marks}m</span>
                  {item.occurrence > 1 && (
                    <span className="qs-report__priority-q-tag">{item.occurrence}×</span>
                  )}
                </div>
                <p className="qs-report__priority-q-topic">{item.topic}</p>
                <p className="qs-report__priority-q-preview">
                  {item.preview || "Question text unavailable"}
                </p>
                {reason && <p className="qs-report__priority-q-reason">{reason}</p>}
                <a href={`#question-${item.id}`} className="qs-report__priority-q-link">
                  View question ↓
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
