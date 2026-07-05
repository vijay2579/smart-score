import { useMemo, useState } from "react";
import { formatStudyMinutes, priorityTierMeta } from "../../utils/questionSetAnalytics";
import PriorityTierQuestions from "./PriorityTierQuestions";
import ReportTabShell from "./ReportTabShell";

const PRIORITY_TIERS = ["high", "medium", "low"];

const TIER_TAB_TONES = {
  high: "priority-high",
  medium: "priority-medium",
  low: "priority-low",
};

export default function PriorityQuestionsPanel({
  priorityTiers,
  timeBudget,
  questions = [],
  aiPrioritiesById = {},
  sectionId,
}) {
  const [activeKey, setActiveKey] = useState("high");

  const tabs = useMemo(
    () =>
      PRIORITY_TIERS.map((tier) => {
        const meta = priorityTierMeta(tier);
        const items = priorityTiers[tier] ?? [];
        const minutes =
          tier === "high"
            ? timeBudget.highMinutes
            : tier === "medium"
              ? timeBudget.mediumMinutes
              : timeBudget.lowMinutes;

        return {
          key: tier,
          label: meta.label,
          tone: TIER_TAB_TONES[tier],
          badge: `${formatStudyMinutes(minutes)} · ${items.length} Q`,
        };
      }),
    [priorityTiers, timeBudget.highMinutes, timeBudget.mediumMinutes, timeBudget.lowMinutes],
  );

  const hasQuestions = PRIORITY_TIERS.some((tier) => (priorityTiers[tier]?.length ?? 0) > 0);
  if (!hasQuestions) return null;

  return (
    <section
      id={sectionId}
      className="qs-report__section qs-report__section--wide qs-report__priority-panel"
      aria-label="Question priorities"
    >
      <h3 className="qs-report__section-title">Question priorities</h3>
      <ReportTabShell
        idPrefix="qs-priority"
        ariaLabel="Priority tiers"
        tabs={tabs}
        activeKey={activeKey}
        onTabChange={setActiveKey}
        panelClassName="qs-report__priority-tab-panel"
      >
        {(activeTab) => (
          <PriorityTierQuestions
            tier={activeTab.key}
            tierItems={priorityTiers[activeTab.key] ?? []}
            questions={questions}
            aiPrioritiesById={aiPrioritiesById}
          />
        )}
      </ReportTabShell>
    </section>
  );
}
