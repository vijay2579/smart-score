import { useMemo } from "react";
import { useGetSubjectTopicsQuery, useGetTopicUnitsQuery } from "../../store/contentApi";
import ModuleTabsAccordion from "./ModuleTabsAccordion";

/**
 * Questions grouped by syllabus module (topic.unit_number), in the order
 * they were given — every matched question is shown (no cap). Questions
 * whose topic has no unit fall under "Other topics". Modules with no
 * matched question list the syllabus topics of that module instead, so
 * every module 1..5 is always visible with something meaningful in it.
 */
export default function ModuleGroupedQuestionList({ questions = [], subjectId }) {
  const topicIds = useMemo(
    () => Array.from(new Set(questions.map((q) => q.topic_id).filter(Boolean))),
    [questions],
  );
  const { data: topicUnits = [] } = useGetTopicUnitsQuery({ topicIds }, { skip: topicIds.length === 0 });
  const { data: subjectTopics = [] } = useGetSubjectTopicsQuery(subjectId, { skip: !subjectId });
  const unitByTopic = useMemo(
    () => new Map((topicUnits ?? []).map((t) => [t.id, Number(t.unit_number) || 0])),
    [topicUnits],
  );
  const topicsByUnit = useMemo(() => {
    const map = new Map();
    for (const t of subjectTopics ?? []) {
      const unit = Number(t.unit_number) || 0;
      if (!map.has(unit)) map.set(unit, []);
      map.get(unit).push(t.name);
    }
    return map;
  }, [subjectTopics]);

  const groups = useMemo(() => {
    const byUnit = new Map();
    for (const q of questions) {
      const unit = unitByTopic.get(q.topic_id) || 0;
      if (!byUnit.has(unit)) byUnit.set(unit, []);
      byUnit.get(unit).push(q);
    }
    return Array.from(byUnit.entries())
      .sort(([a], [b]) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0) || a - b)
      .reduce((acc, [unit, items]) => {
        const startIndex = acc.length ? acc[acc.length - 1].startIndex + acc[acc.length - 1].items.length : 0;
        acc.push({ unit, items, startIndex });
        return acc;
      }, []);
  }, [questions, unitByTopic]);

  if (groups.length === 0) return null;

  return <ModuleTabsAccordion groups={groups} topicsByUnit={topicsByUnit} includeEmptyModules={false} />;
}
