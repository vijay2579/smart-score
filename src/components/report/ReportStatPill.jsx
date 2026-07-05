export default function ReportStatPill({ value, label }) {
  return (
    <div className="qs-report__stat">
      <span className="qs-report__stat-value">{value}</span>
      <span className="qs-report__stat-label">{label}</span>
    </div>
  );
}
