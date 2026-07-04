export function buildTourSteps({ firstName, isAdmin }) {
  const name = firstName?.trim() || "there";

  const steps = [
    {
      id: "welcome",
      placement: "center",
      eyebrow: "Welcome aboard",
      title: `${name}, you're in.`,
      body: "Smart Score reads years of exam papers and ranks what actually scores — repeat questions, heavy topics, and what to revise first.",
      bullets: [
        "Built for students who want big marks without burning out",
        "Your university, branch, and semester tailor every result",
        "This quick tour takes under a minute",
      ],
      icon: "sparkle",
    },
    {
      id: "dashboard-hero",
      target: '[data-tour="dashboard-hero"]',
      placement: "bottom",
      eyebrow: "Your home base",
      title: "This is your command centre",
      body: "The dashboard explains how Smart Score thinks — patterns over textbooks. Come back here anytime for the big picture.",
      bullets: [
        "Personalised with your name once details are saved",
        "The story on the left — why this exists",
        "The pitch on the right — what the AI does for you",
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
      title: "Overview — always one click away",
      body: "The sidebar is your map. Overview brings you back to this dashboard from any tool.",
      bullets: ["Use the menu icon on mobile to open the sidebar", "Collapse it on desktop to save space"],
      icon: "compass",
    },
  ];

  if (!isAdmin) {
    steps.push({
      id: "sidebar-subscriptions",
      target: '[data-tour="sidebar-subscriptions"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: "Subscriptions",
      title: "Track what you've unlocked",
      body: "Subscriptions sits right under Overview — your place to see active subject access, successful payments, and why upgrading is worth it.",
      bullets: [
        "Active subscriptions show days left on each subject",
        "Payment history lists completed checkouts only",
        "Unlock more subjects anytime from this page",
      ],
      icon: "coin",
    });
  }

  steps.push(
    {
      id: "sidebar-external",
      target: '[data-tour="sidebar-external"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: "External preparations",
      title: "Past-paper intelligence",
      body: "External tools analyse university exam history — ranked repeats, key topics, keyword trends, model papers, and more.",
      bullets: [
        "Top Questions — highest-value repeats first",
        "Key Topics & Keyword Trends — where marks cluster",
        "Paper Archive & Saved — browse and bookmark",
      ],
      icon: "globe",
    },
    {
      id: "sidebar-internal",
      target: '[data-tour="sidebar-internal"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: "Internal preparations",
      title: "Unit tests & college papers",
      body: "Internal tools map your syllabus units to matched questions — perfect before unit tests and internals.",
      bullets: [
        "Units & Modules is the main internal tool",
        "College-wise analysis when your college is on file",
      ],
      icon: "book",
    },
    {
      id: "units-modules",
      target: '[data-tour="sidebar-units-modules"]',
      placement: "right",
      mobilePlacement: "center",
      openSidebarOnMobile: true,
      eyebrow: "Units & Modules",
      title: "How it works",
      body: "Paste whatever you're covering — a unit name, module title, or bullet points from your desk notes. Smart Score finds every exam question that matches.",
      bullets: [
        "Pick your subject first, then paste syllabus text into the search box",
        "AI scans the question bank and returns matched practice questions",
        "Filter results by marks, topics, and type — same as other tools",
        "Each search uses credits; unlocking a subject adds bonus credits",
      ],
      icon: "search",
    },
    {
      id: "dashboard-external",
      target: '[data-tour="dashboard-external"]',
      placement: "top",
      eyebrow: "Quick launch",
      title: "External tools at a glance",
      body: "These tiles mirror the sidebar — jump straight into Top Questions, Key Topics, or any external tool.",
      bullets: ["Each tile summarises what you'll get", "Pick one and choose your subject on the next screen"],
      icon: "grid",
    },
    {
      id: "dashboard-internal",
      target: '[data-tour="dashboard-internal"]',
      placement: "left",
      eyebrow: "Quick launch",
      title: "Units & Modules from the dashboard",
      body: "This tile opens the same Units & Modules flow — fastest way to turn today's syllabus into a practice set.",
      bullets: ["One click from here or the sidebar", "Ideal right before a unit test or internal"],
      icon: "search",
    },
    {
      id: "header-profile",
      target: '[data-tour="header-profile"]',
      placement: "bottom-end",
      eyebrow: "Your account",
      title: "Profile lives up here",
      body: "Update your semester, phone, or college anytime from the avatar menu — keeping results accurate.",
      bullets: ["Tap your initial to open the menu", "Profile opens the details form you just completed"],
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
      title: "Upgrade when you're ready",
      body: "Some subjects are free to preview. Upgrade unlocks the full question bank, model papers, and every filter.",
      bullets: ["Upgrade button at the bottom of the sidebar", "Pay only for the subjects you need"],
      icon: "upgrade",
    });
  }

  steps.push(
    {
      id: "subject-picker",
      placement: "center",
      eyebrow: "Almost there",
      title: "Choose a subject on every tool page",
      body: "When you open Top Questions, Key Topics, or any analytics page, a subject bar appears at the top. Pick your subject first — everything ranks for that paper.",
      bullets: [
        "Subject picker + filters sit below the header",
        "Free subjects show a preview; upgrade unlocks the full bank",
        "Filters narrow by marks, topics, and question type",
      ],
      icon: "filter",
    },
    {
      id: "finish",
      placement: "center",
      eyebrow: "You're ready",
      title: "Go score bigger.",
      body: "Open External → Top Questions, pick your subject, and start with the highest-value repeats. Lazy study. Loud results.",
      bullets: [
        "Dashboard anytime via Overview in the sidebar",
        !isAdmin ? "Subscriptions shows what's unlocked and what you've paid" : "Your details power every ranking — keep them up to date",
      ],
      icon: "rocket",
      isLast: true,
    },
  );

  return steps;
}
