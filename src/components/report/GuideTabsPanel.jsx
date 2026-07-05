import { useEffect, useState } from "react";
import ReportTabShell from "./ReportTabShell";

export default function GuideTabsPanel({ panels, sectionId }) {
  const [activeKey, setActiveKey] = useState(panels[0]?.key ?? "");

  useEffect(() => {
    if (!panels.some((panel) => panel.key === activeKey)) {
      setActiveKey(panels[0]?.key ?? "");
    }
  }, [panels, activeKey]);

  if (panels.length === 0) return null;

  const tabs = panels.map((panel) => ({
    key: panel.key,
    label: panel.title,
    tone: panel.tone,
  }));

  return (
    <section
      id={sectionId}
      className="qs-report__section qs-report__section--wide"
      aria-label="Study guidance"
    >
      <h3 className="qs-report__section-title">Study guidance</h3>
      <ReportTabShell
        idPrefix="qs-guide"
        ariaLabel="Study guidance topics"
        tabs={tabs}
        activeKey={activeKey}
        onTabChange={setActiveKey}
      >
        {(activeTab) => {
          const panel = panels.find((item) => item.key === activeTab.key);
          if (!panel) return null;
          return (
            <ul className="qs-report__guide-list">
              {panel.items.map((item, index) => (
                <li key={`${panel.key}-${index}`}>{item}</li>
              ))}
            </ul>
          );
        }}
      </ReportTabShell>
    </section>
  );
}
