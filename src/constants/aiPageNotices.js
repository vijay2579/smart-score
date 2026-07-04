import { ROUTES } from "../routes/paths";

export const AI_PAGE_NOTICES = {
  [ROUTES.dashboard]: {
    badge: "AI-powered insights",
    title: "Predictions built on real exam patterns",
    message:
      "Rankings, topics, keywords, and model papers use AI to find patterns across years of past papers. Use them to focus your prep — always cross-check with your syllabus.",
  },
  [ROUTES.mostAppeared]: {
    badge: "AI-ranked questions",
    title: "Repeat questions, ranked by AI",
    message:
      "We analyse how often each question has appeared and use AI to surface the ones most likely to return. Start at the top for the highest-yield revision.",
  },
  [ROUTES.mostTopics]: {
    badge: "AI topic analysis",
    title: "High-yield topics, identified by AI",
    message:
      "AI weighs frequency and spread across papers to highlight the topics that carry the most exam weight for your subject.",
  },
  [ROUTES.mostKeywords]: {
    badge: "AI keyword trends",
    title: "Recurring terms, mapped by AI",
    message:
      "Keywords are extracted and ranked using AI so you can see which concepts examiners return to most — before you drill into the questions.",
  },
  [ROUTES.predicted]: {
    badge: "AI-generated papers",
    title: "Model papers built with AI",
    message:
      "Each mock paper is AI-generated from historical exam patterns for your subject. Use them for practice — they are guides, not guaranteed predictions.",
  },
  [ROUTES.browsePaper]: {
    badge: "AI-enriched archive",
    title: "Past papers, organised with AI",
    message:
      "Questions come from official past papers. AI helps link them to topics and trends so you can browse faster and study smarter.",
  },
  [ROUTES.bookmarks]: {
    badge: "Your shortlist",
    title: "Saved from AI-analysed questions",
    message:
      "Every bookmark comes from our AI-ranked question pools. Keep your must-revise list here for quick, focused sessions before the exam.",
  },
  [ROUTES.syllabusSearch]: {
    badge: "AI syllabus match",
    title: "Paste topics, get matching questions",
    message:
      "Gemini extracts topics and keywords from your paste first, then we query our bank for matching past-paper questions for this subject.",
  },
};

export function getAiPageNotice(pathname) {
  return AI_PAGE_NOTICES[pathname] ?? null;
}
