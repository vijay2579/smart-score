import { studentPageRead, currentAcademicPage } from "../../../utils/studentPageRead";
import { groupModuleQuestions, rankKeywords, rankTopics } from "../../../utils/academicQuestions";

async function questionsForPage(args, pageKey, signal) {
  if (!args?.subjectId) return { data: [] };
  return studentPageRead({ action: "questions", subjectId: args.subjectId,
    schemeIds: args.schemeIds ?? [], search: args.search ?? "", pageKey }, signal);
}

export function buildQuestionEndpoints(builder) {
  return {
    getMostAppearedQuestions: builder.query({
      queryFn(args, api) {
        return questionsForPage(args, currentAcademicPage("mostAppeared", ["mostAppeared", "mostTopics", "mostKeywords"]), api.signal);
      },
    }),
    getTopicUnits: builder.query({
      queryFn({ topicIds = [] } = {}, api) {
        if (!topicIds.length) return { data: [] };
        return studentPageRead({ action: "topicUnits", topicIds: topicIds.slice(0, 200) }, api.signal);
      },
    }),
    getSubjectTopics: builder.query({
      queryFn(subjectId, api) {
        if (!subjectId) return { data: [] };
        return studentPageRead({ action: "topics", subjectId }, api.signal);
      },
    }),
    getModulePredictedQuestions: builder.query({
      async queryFn(arg, api) {
        const subjectId = typeof arg === "string" ? arg : arg?.subjectId;
        const result = await questionsForPage({ subjectId }, "predicted", api.signal);
        if (result.error) return result;
        return { data: groupModuleQuestions(result.data, typeof arg === "object" ? arg?.perModule : 8) };
      },
    }),
    getQuestionAppearances: builder.query({
      queryFn({ questionId, schemeIds = [] } = {}, api) {
        if (!questionId) return { data: [] };
        const pageKey = currentAcademicPage("mostAppeared", ["mostAppeared", "mostTopics", "mostKeywords", "predicted", "browsePaper", "predictionAnalysis"]);
        return studentPageRead({ action: "appearances", questionId, schemeIds, pageKey }, api.signal);
      },
    }),
    getMostAskedTopics: builder.query({
      async queryFn(args = {}, api) {
        const result = await questionsForPage(args, "mostTopics", api.signal);
        return result.error ? result : { data: rankTopics(result.data) };
      },
    }),
    getQuestionsByTopic: builder.query({
      async queryFn(args, api) {
        if (!args?.topicId) return { data: [] };
        const result = await questionsForPage(args, "mostTopics", api.signal);
        return result.error ? result : { data: result.data.filter((q) => q.topic_id === args.topicId) };
      },
    }),
    getMostAskedKeywords: builder.query({
      async queryFn(args = {}, api) {
        const result = await questionsForPage(args, "mostKeywords", api.signal);
        return result.error ? result : { data: rankKeywords(result.data) };
      },
    }),
    getQuestionsByKeyword: builder.query({
      async queryFn(args, api) {
        if (!args?.keyword) return { data: [] };
        const result = await questionsForPage(args, "mostKeywords", api.signal);
        if (result.error) return result;
        const keyword = args.keyword.trim().toLowerCase();
        return { data: result.data.filter((q) => (q.keywords ?? []).some((k) => k.trim().toLowerCase() === keyword)) };
      },
    }),
  };
}
