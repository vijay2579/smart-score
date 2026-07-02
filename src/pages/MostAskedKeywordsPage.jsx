import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import AccordionRow from "../components/core/AccordionRow";
import QuestionCard from "../components/core/QuestionCard";
import SubjectPicker from "../components/core/SubjectPicker";
import { useGetMostAskedKeywordsQuery, useGetQuestionsByKeywordQuery } from "../store/contentApi";
import { CARD, EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

// A handful of hues cycled by rank so the bubble chart reads as
// distinct clusters rather than one undifferentiated blob of blue.
const BUBBLE_COLORS = ["#2563eb", "#7c3aed", "#0d9488", "#d97706", "#dc2626", "#0891b2", "#65a30d", "#db2777"];

const BAR_TOP_N = 12;
const BUBBLE_TOP_N = 20;
const MIN_BUBBLE_RADIUS = 16;
const MAX_BUBBLE_RADIUS = 46;

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function BarTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { keyword, totalAppearances, questionCount } = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-900">{keyword}</p>
      <p className="text-slate-500">{totalAppearances} total appearances</p>
      <p className="text-slate-500">{questionCount} distinct questions</p>
    </div>
  );
}

function BubbleTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { keyword, totalAppearances, questionCount } = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-900">{keyword}</p>
      <p className="text-slate-500">{questionCount} distinct questions</p>
      <p className="text-slate-500">{totalAppearances} total appearances</p>
    </div>
  );
}

// Custom dot so each bubble can carry its own radius (scaled off
// totalAppearances) and, space permitting, its keyword label baked
// right into the circle instead of relying purely on the tooltip.
function KeywordBubble({ cx, cy, payload, minValue, maxValue, color }) {
  const ratio = maxValue === minValue ? 0.5 : (payload.totalAppearances - minValue) / (maxValue - minValue);
  const radius = MIN_BUBBLE_RADIUS + ratio * (MAX_BUBBLE_RADIUS - MIN_BUBBLE_RADIUS);

  return (
    <g>
      <circle cx={cx} cy={cy} r={radius} fill={color} fillOpacity={0.78} stroke={color} strokeWidth={1.5} />
      {radius >= 20 && (
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="middle"
          className="pointer-events-none select-none fill-white text-[10px] font-semibold"
        >
          {truncate(payload.keyword, Math.round(radius / 2.6))}
        </text>
      )}
    </g>
  );
}

// One accordion row: the header (keyword, total appearances, distinct
// question count) is always visible; expanding it loads and shows
// every question containing that keyword, rendered with the exact
// same `QuestionCard` used on Most Appeared Questions.
function KeywordRow({ subjectId, keyword, rank, maxAppearances, isOpen, onToggle }) {
  const { data: questions = [], isFetching } = useGetQuestionsByKeywordQuery(
    { subjectId, keyword: keyword.keyword },
    { skip: !isOpen },
  );

  return (
    <AccordionRow
      rank={rank}
      title={keyword.keyword}
      badgeText={`${keyword.totalAppearances} appearances`}
      progressRatio={keyword.totalAppearances / maxAppearances}
      subtitle={`${keyword.questionCount} distinct questions`}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {isFetching && <p className="py-3 text-sm text-slate-500">Loading questions…</p>}
      {!isFetching && questions.length === 0 && (
        <div className={EMPTY_STATE}>No questions found for this keyword.</div>
      )}
      {!isFetching &&
        questions.length > 0 &&
        questions.map((question, index) => (
          <QuestionCard key={question.id} question={question} rank={index + 1} />
        ))}
    </AccordionRow>
  );
}

export default function MostAskedKeywordsPage() {
  const [subject, setSubject] = useState(null);
  const [expandedKeyword, setExpandedKeyword] = useState(null);
  const { data: keywords = [], isFetching } = useGetMostAskedKeywordsQuery(subject?.id, {
    skip: !subject?.id,
  });

  const maxAppearances = keywords[0]?.totalAppearances || 1;

  const barData = useMemo(
    () => [...keywords].slice(0, BAR_TOP_N).sort((a, b) => a.totalAppearances - b.totalAppearances),
    [keywords],
  );

  const bubbleData = useMemo(() => keywords.slice(0, BUBBLE_TOP_N), [keywords]);
  const bubbleValueRange = useMemo(() => {
    const values = bubbleData.map((k) => k.totalAppearances);
    return { min: Math.min(...values, 0), max: Math.max(...values, 1) };
  }, [bubbleData]);

  const barChartHeight = Math.max(280, barData.length * 34);

  return (
    // max-sm: overrides only shrink horizontal padding on phones — the
    // rank badges/chevron/progress bar inside already need every pixel
    // of width they can get once nested under an expanded accordion row.
    <div className={`${PAGE_CONTAINER} max-sm:px-3`}>
      <SubjectPicker
        onChange={(value) => {
          setSubject(value);
          setExpandedKeyword(null);
        }}
      />

      <div className="mt-6 space-y-6">
        {!subject && <div className={EMPTY_STATE}>Select a subject to see its most recurring keywords.</div>}
        {subject && isFetching && <div className={EMPTY_STATE}>Loading keywords…</div>}
        {subject && !isFetching && keywords.length === 0 && (
          <div className={EMPTY_STATE}>No keywords recorded for this subject yet.</div>
        )}

        {subject && !isFetching && keywords.length > 0 && (
          <>
            <div className={`${CARD} max-sm:px-2`}>
              {keywords.map((keyword, index) => (
                <KeywordRow
                  key={keyword.keyword}
                  subjectId={subject.id}
                  keyword={keyword}
                  rank={index + 1}
                  maxAppearances={maxAppearances}
                  isOpen={expandedKeyword === keyword.keyword}
                  onToggle={() =>
                    setExpandedKeyword((current) => (current === keyword.keyword ? null : keyword.keyword))
                  }
                />
              ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className={`${CARD} max-sm:px-2`}>
                <p className="text-sm font-semibold text-slate-900">Top keywords by total appearances</p>
                <div className="mt-4" style={{ height: barChartHeight }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barData} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} />
                      <YAxis
                        type="category"
                        dataKey="keyword"
                        width={120}
                        tick={{ fontSize: 12, fill: "#334155" }}
                        tickFormatter={(value) => truncate(value, 16)}
                      />
                      <Tooltip content={<BarTooltip />} cursor={{ fill: "#f1f5f9" }} />
                      <Bar dataKey="totalAppearances" fill="#2563eb" radius={[0, 6, 6, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className={`${CARD} max-sm:px-2`}>
                <p className="text-sm font-semibold text-slate-900">Breadth vs. repetition</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Further right = more distinct questions. Higher = recurs more often. Bigger = both.
                </p>
                <div className="mt-4" style={{ height: barChartHeight }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 20, right: 16, bottom: 8, left: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        dataKey="questionCount"
                        name="Distinct questions"
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: "#64748b" }}
                        label={{ value: "Distinct questions", position: "insideBottom", offset: -4, fontSize: 12, fill: "#64748b" }}
                      />
                      <YAxis
                        type="number"
                        dataKey="totalAppearances"
                        name="Total appearances"
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: "#64748b" }}
                        label={{ value: "Total appearances", angle: -90, position: "insideLeft", fontSize: 12, fill: "#64748b" }}
                      />
                      <ZAxis type="number" dataKey="totalAppearances" range={[MIN_BUBBLE_RADIUS, MAX_BUBBLE_RADIUS]} />
                      <Tooltip content={<BubbleTooltip />} cursor={{ strokeDasharray: "3 3" }} />
                      <Scatter
                        data={bubbleData}
                        shape={(props) => (
                          <KeywordBubble
                            {...props}
                            minValue={bubbleValueRange.min}
                            maxValue={bubbleValueRange.max}
                            color={BUBBLE_COLORS[props.index % BUBBLE_COLORS.length]}
                          />
                        )}
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
