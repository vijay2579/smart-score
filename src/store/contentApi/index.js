import { createApi, fakeBaseQuery } from "@reduxjs/toolkit/query/react";
import { buildAdminEndpoints } from "./endpoints/admin";
import { buildBookmarkEndpoints } from "./endpoints/bookmarks";
import { buildPaperEndpoints } from "./endpoints/papers";
import { buildQuestionEndpoints } from "./endpoints/questions";
import { buildSearchEndpoints } from "./endpoints/search";
import { buildFeedbackEndpoints } from "./endpoints/feedback";
import { buildPaymentQueryEndpoints } from "./endpoints/paymentQueries";
import { buildSettingsEndpoints } from "./endpoints/settings";
import { buildSubjectEndpoints } from "./endpoints/subjects";
import { buildSubscriptionEndpoints } from "./endpoints/subscriptions";
import { buildVtuResultsEndpoints } from "./endpoints/vtuResults";
import { CONTENT_API_TAG_TYPES } from "./tagTypes";

// All endpoints use `queryFn` (custom fetch logic per-endpoint) rather
// than a shared `query` + `baseQuery`, since each one is a distinct
// supabase-js call — a Firebase/Supabase-style RTK Query setup doesn't
// benefit from the usual fetch-based baseQuery abstraction. RLS/auth
// continues to flow through the existing `supabase` client as-is.
export const contentApi = createApi({
  reducerPath: "contentApi",
  baseQuery: fakeBaseQuery(),
  tagTypes: CONTENT_API_TAG_TYPES,
  endpoints: (builder) => ({
    ...buildSubjectEndpoints(builder),
    ...buildQuestionEndpoints(builder),
    ...buildBookmarkEndpoints(builder),
    ...buildPaperEndpoints(builder),
    ...buildSubscriptionEndpoints(builder),
    ...buildAdminEndpoints(builder),
    ...buildSearchEndpoints(builder),
    ...buildSettingsEndpoints(builder),
    ...buildFeedbackEndpoints(builder),
    ...buildPaymentQueryEndpoints(builder),
    ...buildVtuResultsEndpoints(builder),
  }),
});

export const {
  useLazyGetSubjectOptionsQuery,
  useGetSubjectSemesterOptionsQuery,
  useGetDashboardOverviewQuery,
  useGetMostAppearedQuestionsQuery,
  useGetQuestionAppearancesQuery,
  useGetMostAskedTopicsQuery,
  useGetQuestionsByTopicQuery,
  useGetMostAskedKeywordsQuery,
  useGetQuestionsByKeywordQuery,
  useGetBookmarksQuery,
  useAddBookmarkMutation,
  useRemoveBookmarkMutation,
  useGetPapersForSubjectQuery,
  useGetPredictionRetrospectiveAnalysisQuery,
  useGeneratePredictionAnalysisMutation,
  useGetSchemesForSubjectQuery,
  useGetPaperQuestionsQuery,
  useGetCachedModelPapersQuery,
  useGenerateModelPapersMutation,
  useGetSubjectPricingQuery,
  useGetSubjectAccessQuery,
  useGetMyUnlockedSubjectsQuery,
  useLazyGetMyUnlockedSubjectsQuery,
  useGetMySubscriptionsQuery,
  useGetMyPaymentsQuery,
  useGetMyCreditPaymentsQuery,
  useCreatePaymentOrderMutation,
  useVerifyPaymentMutation,
  useGetDiscountTiersQuery,
  useSaveDiscountTiersMutation,
  useGetAdminSubjectsPricingQuery,
  useGetSubjectPricingDefaultsQuery,
  useApplyDefaultSubjectPricingMutation,
  useGetAdminUsersQuery,
  useResetUserDevicesMutation,
  useGrantAdminSearchCreditsMutation,
  useGetAdminSecurityEventsQuery,
  useGetAdminSubjectOptionsQuery,
  useGetAdminPaymentsQuery,
  useGetAdminCreditPaymentsQuery,
  useGetAdminPaymentQueriesQuery,
  useUpdateAdminPaymentQueryStatusMutation,
  useLazyGetAdminLinkedPaymentOrderQuery,
  useGetAdminPaperIssuesQuery,
  useGetAdminSchemeOptionsQuery,
  useFixQuestionPaperSchemeMutation,
  useResolvePaperIssueMutation,
  useRetryPaperProcessingMutation,
  useDeleteQuestionPaperMutation,
  useDeleteSubjectMutation,
  useSearchBySyllabusMutation,
  useCompareQuestionPaperMutation,
  useGetQuestionPaperComparisonMutation,
  useGetMyQuestionPaperComparisonsQuery,
  useDeleteQuestionPaperComparisonMutation,
  useGetMySearchInsightsQuery,
  useGetSearchInsightByIdQuery,
  useDeleteMySearchInsightMutation,
  useGetMySearchCreditsQuery,
  useGetSearchCreditPacksQuery,
  useGetAdminSearchCreditPacksQuery,
  useSaveSearchCreditPacksMutation,
  useCreateCreditOrderMutation,
  useVerifyCreditPaymentMutation,
  useGetPaywallSettingsQuery,
  useSavePaywallSettingsMutation,
  useSaveDonationButtonEnabledMutation,
  useSaveDonationQrCodeMutation,
  useGetSecuritySettingsQuery,
  useSaveSecuritySettingsMutation,
  useGetMyAppRatingQuery,
  useSubmitAppRatingMutation,
  useSubmitFeedbackMutation,
  useGetMyPaymentQueriesQuery,
  useSubmitPaymentQueryMutation,
  useGetAdminPredictionReportCandidatesQuery,
  useClearAdminPredictionReportMutation,
  useClearAllAdminPredictionReportsMutation,
  useGetAdminModelPaperCandidatesQuery,
  useGetAdminInsightsOverviewQuery,
  useGetMyResultUsnQuery,
  useLookupStudentResultQuery,
  useLazyLookupStudentResultQuery,
  useUpsertMyResultSemesterMutation,
  useListVtuFetchExamsQuery,
  useStartVtuFetchSessionMutation,
  useSubmitVtuFetchResultMutation,
} = contentApi;
