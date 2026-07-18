import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  buildQuestionShareChartData,
  buildSemesterVolumeChartData,
  DASHBOARD_CHART_COLORS,
  formatSemesterChartLabel,
  normalizeDashboardSemester,
} from "../../utils/dashboardOverview";

function ChartPanel({ title, description, children }) {
  return (
    <article className="dashboard-chart">
      <header className="dashboard-chart__head">
        <h2 className="dashboard-chart__title">{title}</h2>
        <p className="dashboard-chart__desc">{description}</p>
      </header>
      <div className="dashboard-chart__body">{children}</div>
    </article>
  );
}

function SemesterAxisTick({ x, y, payload, textAnchor = "middle", dy = 14, dx = 0 }) {
  const semester = payload?.value;
  if (semester == null) return null;

  return (
    <text
      x={x}
      y={y}
      dx={dx}
      dy={dy}
      textAnchor={textAnchor}
      fill="#64748b"
      fontSize={10}
      fontWeight={600}
    >
      {formatSemesterChartLabel(semester)}
    </text>
  );
}

function VolumeTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;

  const row = payload[0]?.payload;
  return (
    <div className="dashboard-chart__tooltip">
      <p className="dashboard-chart__tooltip-title">
        {row?.semester != null ? formatSemesterChartLabel(row.semester) : row?.label}
      </p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="dashboard-chart__tooltip-row">
          <span className="dashboard-chart__tooltip-dot" style={{ background: entry.color }} />
          {entry.name}: <strong>{Number(entry.value).toLocaleString()}</strong>
        </p>
      ))}
      {row?.subjects != null && (
        <p className="dashboard-chart__tooltip-foot">
          {row.subjects} subject{row.subjects === 1 ? "" : "s"} tracked
        </p>
      )}
    </div>
  );
}

function ShareTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;

  const row = payload[0]?.payload;
  return (
    <div className="dashboard-chart__tooltip">
      <p className="dashboard-chart__tooltip-title">{row?.name}</p>
      <p className="dashboard-chart__tooltip-row">
        Questions: <strong>{Number(row?.value ?? 0).toLocaleString()}</strong>
      </p>
      <p className="dashboard-chart__tooltip-row">
        Share of branch bank: <strong>{row?.share ?? 0}%</strong>
      </p>
    </div>
  );
}

function VolumeLegend() {
  const items = [
    { label: "Past papers", color: DASHBOARD_CHART_COLORS.papers },
    { label: "Unique questions", color: DASHBOARD_CHART_COLORS.questions },
  ];

  return (
    <ul className="dashboard-chart__legend" aria-label="Chart legend">
      {items.map((item) => (
        <li key={item.label} className="dashboard-chart__legend-item">
          <span className="dashboard-chart__legend-dot" style={{ background: item.color }} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function SemesterVolumeChart({ data, currentSemester }) {
  const currentSem = normalizeDashboardSemester(currentSemester);

  return (
    <div className="dashboard-chart__stack">
      <ResponsiveContainer width="100%" height={188}>
        <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 8 }} barGap={3} barCategoryGap="16%">
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="semester"
            tick={<SemesterAxisTick dy={14} />}
            axisLine={{ stroke: "#e2e8f0" }}
            tickLine={false}
            interval={0}
          />
          <YAxis
            tick={{ fill: "#94a3b8", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            width={28}
          />
          <Tooltip content={<VolumeTooltip />} cursor={{ fill: "rgba(37, 99, 235, 0.06)" }} />
          <Bar dataKey="papers" name="Past papers" radius={[3, 3, 0, 0]}>
            {data.map((row) => (
              <Cell
                key={`papers-${row.semester}`}
                fill={
                  currentSem === row.semester
                    ? DASHBOARD_CHART_COLORS.papersHighlight
                    : DASHBOARD_CHART_COLORS.papers
                }
              />
            ))}
          </Bar>
          <Bar dataKey="questions" name="Unique questions" radius={[4, 4, 0, 0]}>
            {data.map((row) => (
              <Cell
                key={`questions-${row.semester}`}
                fill={
                  currentSem === row.semester
                    ? DASHBOARD_CHART_COLORS.questionsHighlight
                    : DASHBOARD_CHART_COLORS.questions
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <VolumeLegend />
    </div>
  );
}

function ShareLegend({ data }) {
  return (
    <ul className="dashboard-chart__legend dashboard-chart__legend--share" aria-label="Chart legend">
      {data.map((row, index) => (
        <li key={row.semester} className="dashboard-chart__legend-item">
          <span
            className="dashboard-chart__legend-dot"
            style={{ background: DASHBOARD_CHART_COLORS.pie[index % DASHBOARD_CHART_COLORS.pie.length] }}
            aria-hidden="true"
          />
          {row.name} · {row.share}%
        </li>
      ))}
    </ul>
  );
}

function QuestionShareChart({ data }) {
  return (
    <div className="dashboard-chart__stack">
      <ResponsiveContainer width="100%" height={168}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={38}
            outerRadius={62}
            paddingAngle={2}
            stroke="#fff"
            strokeWidth={2}
          >
            {data.map((row, index) => (
              <Cell key={row.semester} fill={DASHBOARD_CHART_COLORS.pie[index % DASHBOARD_CHART_COLORS.pie.length]} />
            ))}
          </Pie>
          <Tooltip content={<ShareTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <ShareLegend data={data} />
    </div>
  );
}

function SubjectCoverageChart({ data, currentSemester }) {
  const currentSem = normalizeDashboardSemester(currentSemester);

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
        <XAxis
          type="number"
          tick={{ fill: "#94a3b8", fontSize: 10 }}
          axisLine={false}
          tickLine={false}
          allowDecimals={false}
        />
        <YAxis
          type="category"
          dataKey="semester"
          tick={<SemesterAxisTick textAnchor="end" dy={4} dx={-4} />}
          axisLine={{ stroke: "#e2e8f0" }}
          tickLine={false}
          width={54}
          interval={0}
        />
        <Tooltip
          cursor={{ fill: "rgba(5, 150, 105, 0.06)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const row = payload[0].payload;
            return (
              <div className="dashboard-chart__tooltip">
                <p className="dashboard-chart__tooltip-title">
                  {row?.semester != null ? formatSemesterChartLabel(row.semester) : row?.label}
                </p>
                <p className="dashboard-chart__tooltip-row">
                  Subjects tracked: <strong>{row.subjects}</strong>
                </p>
                <p className="dashboard-chart__tooltip-row">
                  Past papers: <strong>{row.papers}</strong>
                </p>
              </div>
            );
          }}
        />
        <Bar dataKey="subjects" name="Subjects" radius={[0, 4, 4, 0]}>
          {data.map((row) => (
            <Cell
              key={`subjects-${row.semester}`}
              fill={
                currentSem === row.semester
                  ? DASHBOARD_CHART_COLORS.subjectsHighlight
                  : DASHBOARD_CHART_COLORS.subjects
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export default function DashboardBranchCharts({ semesterStats = [], currentSemester = null }) {
  const volumeData = useMemo(() => buildSemesterVolumeChartData(semesterStats), [semesterStats]);
  const shareData = useMemo(() => buildQuestionShareChartData(semesterStats), [semesterStats]);
  const currentSem = normalizeDashboardSemester(currentSemester);

  if (volumeData.length === 0) {
    return (
      <div className="dashboard-hub__charts dashboard-hub__charts--empty">
        <p className="dashboard-chart__empty">
          Charts will appear once past papers and questions are available for your branch.
        </p>
      </div>
    );
  }

  return (
    <div className="dashboard-hub__charts">
      <div className="dashboard-hub__charts-intro">
        <h2 className="dashboard-hub__charts-heading">Branch insights at a glance</h2>
        {currentSem != null && (
          <p className="dashboard-hub__charts-note">
            Your semester (Sem {currentSem}) uses highlighted bars where data exists.
          </p>
        )}
      </div>

      <div className="dashboard-hub__charts-grid">
        <ChartPanel
          title="Archive depth by semester"
          description="Compare how many past papers and unique questions we have for each semester in your branch."
        >
          <SemesterVolumeChart data={volumeData} currentSemester={currentSemester} />
        </ChartPanel>

        {shareData.length > 0 && (
          <ChartPanel
            title="Where your question bank sits"
            description="Each slice shows what share of all branch questions lives in that semester."
          >
            <QuestionShareChart data={shareData} />
          </ChartPanel>
        )}

        <ChartPanel
          title="Subject coverage"
          description="How many subjects we track per semester — useful for spotting gaps in your syllabus archive."
        >
          <SubjectCoverageChart data={volumeData} currentSemester={currentSemester} />
        </ChartPanel>
      </div>
    </div>
  );
}
