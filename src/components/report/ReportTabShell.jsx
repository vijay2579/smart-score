export default function ReportTabShell({
  idPrefix,
  ariaLabel,
  tabs,
  activeKey,
  onTabChange,
  children,
  panelClassName = "",
}) {
  const activeTab = tabs.find((tab) => tab.key === activeKey) ?? tabs[0];
  if (!activeTab) return null;

  return (
    <div className="qs-report__tab-shell">
      <div className="qs-report__tab-bar" role="tablist" aria-label={ariaLabel}>
        {tabs.map((tab) => {
          const isActive = activeKey === tab.key;
          const toneClass = tab.tone ? ` qs-report__tab--${tab.tone}` : "";
          return (
            <button
              key={tab.key}
              id={`${idPrefix}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`${idPrefix}-panel-${tab.key}`}
              tabIndex={isActive ? 0 : -1}
              className={`qs-report__tab${isActive ? " qs-report__tab--active" : ""}${toneClass}`}
              onClick={() => onTabChange(tab.key)}
            >
              <span className="qs-report__tab-label">{tab.label}</span>
              {tab.badge ? <span className="qs-report__tab-badge">{tab.badge}</span> : null}
            </button>
          );
        })}
      </div>
      <div
        id={`${idPrefix}-panel-${activeKey}`}
        className={`qs-report__tab-panel${activeTab.tone ? ` qs-report__tab-panel--${activeTab.tone}` : ""}${
          panelClassName ? ` ${panelClassName}` : ""
        }`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-${activeKey}`}
      >
        {children(activeTab)}
      </div>
    </div>
  );
}
