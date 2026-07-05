function MiniBars({ title, items, labelKey = "label" }) {
  if (!items.length) return null;

  return (
    <div className="qs-report__mini-bars" aria-label={title}>
      <h3 className="qs-report__mini-title">{title}</h3>
      <ul className="qs-report__bars">
        {items.slice(0, 5).map((item) => (
          <li key={`${title}-${item[labelKey] ?? item.marks ?? item.type}`} className="qs-report__bar-row">
            <div className="qs-report__bar-head">
              <span className="qs-report__bar-label">
                {item[labelKey] ?? (item.marks != null ? `${item.marks} marks` : item.type)}
              </span>
              <span className="qs-report__bar-meta">
                {item.count} · {item.share}%
              </span>
            </div>
            <div className="qs-report__bar-track" aria-hidden="true">
              <div className="qs-report__bar-fill" style={{ width: `${item.barWidth}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TopicWeightMini({ topics }) {
  if (!topics.length) return null;

  return (
    <div className="qs-report__mini-bars" aria-label="Topic weight">
      <h3 className="qs-report__mini-title">Topic weight — where marks sit</h3>
      <ul className="qs-report__bars">
        {topics.slice(0, 5).map((topic) => (
          <li key={topic.name} className="qs-report__bar-row">
            <div className="qs-report__bar-head">
              <span className="qs-report__bar-label">{topic.name}</span>
              <span className="qs-report__bar-meta">
                {topic.totalMarks}m · {topic.count} Q
              </span>
            </div>
            <div className="qs-report__bar-track" aria-hidden="true">
              <div className="qs-report__bar-fill qs-report__bar-fill--topic" style={{ width: `${topic.barWidth}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ReportBreakdownCharts({ marksBreakdown, typeBreakdown, topicBreakdown, sectionId }) {
  return (
    <div id={sectionId} className="qs-report__breakdown-row">
      <MiniBars title="Marks breakdown" items={marksBreakdown} labelKey="label" />
      <MiniBars title="Question types" items={typeBreakdown} labelKey="label" />
      <TopicWeightMini topics={topicBreakdown} />
    </div>
  );
}
