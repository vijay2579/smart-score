import {
  AI_INSIGHTS_NAV_LABEL,
  INSIGHTS_LABEL,
  KEY_TOPICS_LABEL,
  KEYWORD_TRENDS_LABEL,
  MODEL_PAPERS_LABEL,
  PAST_PAPERS_NAV_LABEL,
  STARRED_QUESTIONS_LABEL,
  UNIT_SEARCH_LABEL,
} from "../routes/paths";

export function buildTourSteps({ firstName, isAdmin, paymentsEnabled = true }) {
  const name = firstName?.trim() || "there";

  const steps = [
    {
      id: "welcome",
      placement: "center",
      eyebrow: "Welcome aboard",
      title: `${name}, here's how Smart Score helps you study.`,
      body: "We analyse years of real exam papers from your university, rank what actually repeats, and use AI to surface the topics, keywords, and questions worth revising first.",
      bullets: [
        "Built for unit tests, internals, and final-semester crunch",
        "Your university, branch, and semester keep every result accurate",
        "This quick tour walks through each tool in under a minute",
      ],
      icon: "sparkle",
    },
    {
      id: "dashboard-toolkit",
      target: '[data-tour="dashboard-toolkit"]',
      placement: "bottom",
      eyebrow: "Overview",
      title: "Your branch dashboard",
      body: "Start here every session. Branch stat tiles summarise past papers and questions; pick a semester and subject to drill into papers, top topics, and quick links.",
      bullets: [
        "Stat tiles — past papers, unique questions, subjects, and semesters covered",
        "Semester & subject picker — auto-selects your branch and current semester",
        "Subject spotlight — papers, questions, topics, and recent archive previews",
        "Charts below show how papers and questions trend across semesters",
      ],
      icon: "home",
    },
    {
      id: "sidebar-overview",
      target: '[data-tour="sidebar-overview"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: "Navigation",
      title: "Overview brings you home",
      body: "The sidebar is your map. Overview returns you to this dashboard from any page — useful when you switch between past-paper tools and AI insights.",
      bullets: [
        "Tap the menu icon on mobile to open the sidebar",
        "Collapse it on desktop for more reading space",
      ],
      icon: "compass",
    },
  ];

  if (!isAdmin && paymentsEnabled) {
    steps.push({
      id: "sidebar-subscriptions",
      target: '[data-tour="sidebar-subscriptions"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: "Subscriptions",
      title: "See what you've unlocked",
      body: "Subscriptions shows active subject access, payment history, and how long each unlock lasts. Unlocking a subject also adds search credits for Units & Modules.",
      bullets: [
        "Active plans show days remaining per subject",
        "Payment history lists completed checkouts only",
        "Upgrade here when you need the full question bank",
      ],
      icon: "coin",
    });
  }

  steps.push(
    {
      id: "sidebar-past-papers",
      target: '[data-tour="sidebar-past-papers"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: PAST_PAPERS_NAV_LABEL,
      title: "Explore what exams asked before",
      body: "These tools rank questions and topics from your university's paper history — best when you want the big picture across a whole subject, not just one unit.",
      bullets: [
        "Top Questions — highest-repeat questions first",
        `${KEY_TOPICS_LABEL} & ${KEYWORD_TRENDS_LABEL} — AI-ranked clusters where marks land`,
        `${MODEL_PAPERS_LABEL} — AI-built practice papers from real patterns`,
        `Paper Archive & ${STARRED_QUESTIONS_LABEL} — browse papers and save questions to revise`,
      ],
      icon: "globe",
    },
    {
      id: "sidebar-ai-insights",
      target: '[data-tour="sidebar-ai-insights"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: AI_INSIGHTS_NAV_LABEL,
      title: "Search your syllabus, get a full report",
      body: `Two tools work together: ${UNIT_SEARCH_LABEL} finds questions for whatever you're studying right now; ${INSIGHTS_LABEL} stores every analytics run for seven days.`,
      bullets: [
        `${UNIT_SEARCH_LABEL} — paste unit or module notes, get matched questions + AI report`,
        `${INSIGHTS_LABEL} — reopen saved priorities, study plans, and guidance`,
        "Ideal when your test covers specific chapters, not the whole subject",
      ],
      icon: "book",
    },
    {
      id: "units-modules",
      target: '[data-tour="sidebar-units-modules"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: UNIT_SEARCH_LABEL,
      title: "How a syllabus search works",
      body: "Paste whatever you're covering — a unit title, module bullets, or notes from class. Smart Score matches real exam questions and builds a full AI analytics report.",
      bullets: [
        "Step 1: Pick your subject",
        "Step 2: Paste syllabus text and tap Find questions",
        "Step 3: Read matched questions and the full AI report",
        "Each search uses credits; subject unlocks add bonus credits",
      ],
      icon: "search",
    },
    {
      id: "header-profile",
      target: '[data-tour="header-profile"]',
      placement: "bottom-end",
      eyebrow: "Your account",
      title: "Keep your profile accurate",
      body: "University, branch, and semester decide which papers and subjects appear. Update them from the avatar menu whenever anything changes — we'll show this tour again after you save.",
      bullets: [
        "Tap your initial to open the menu",
        "Wrong branch = wrong subjects, stats, and search results",
      ],
      icon: "user",
    },
  );

  if (!isAdmin) {
    steps.push({
      id: "sidebar-upgrade",
      target: '[data-tour="sidebar-upgrade"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: "Unlock more",
      title: "Upgrade when you need the full bank",
      body: "Free previews let you explore. Upgrading unlocks every question, AI mock papers, filters, and extra search credits for syllabus runs.",
      bullets: [
        "Upgrade button at the bottom of the sidebar",
        "Pay per subject — only unlock what you're writing",
      ],
      icon: "upgrade",
    });
  }

  steps.push(
    {
      id: "subject-picker",
      placement: "center",
      eyebrow: "On every tool page",
      title: "Always pick your subject first",
      body: "Top Questions, AI Key Topics, Units & Modules, and other analytics pages show a subject bar below the header. Rankings and filters apply only to that subject.",
      bullets: [
        "Subject picker + filters sit below the header on tool pages",
        "Free subjects show a preview; upgrade unlocks everything",
        "Filters narrow by marks, topics, and question type",
      ],
      icon: "filter",
    },
    {
      id: "finish",
      placement: "center",
      eyebrow: "You're ready",
      title: "Your study workflow",
      body: `For syllabus-based prep: open ${UNIT_SEARCH_LABEL}, paste your unit, read the report, then revisit it anytime under ${INSIGHTS_LABEL}. For whole-subject revision, start on Overview, pick a subject, then jump into ${PAST_PAPERS_NAV_LABEL} from the sidebar.`,
      bullets: [
        "Overview → branch stats, subject spotlight, and semester charts",
        `${UNIT_SEARCH_LABEL} → paste → priorities + study plan`,
        `${INSIGHTS_LABEL} → saved reports for 7 days`,
        !isAdmin && paymentsEnabled
          ? "Subscriptions → see unlocks and payments"
          : "Profile → keep university and branch correct",
      ],
      icon: "rocket",
      isLast: true,
    },
  );

  return steps;
}
