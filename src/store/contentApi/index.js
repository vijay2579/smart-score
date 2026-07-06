import { createApi, fakeBaseQuery } from "@reduxjs/toolkit/query/react";
import { buildAdminEndpoints } from "./endpoints/admin";
import { buildBookmarkEndpoints } from "./endpoints/bookmarks";
import { buildPaperEndpoints } from "./endpoints/papers";
import { buildQuestionEndpoints } from "./endpoints/questions";
import { buildSearchEndpoints } from "./endpoints/search";
import { buildFeedbackEndpoints } from "./endpoints/feedback";
import { buildPaymentQueryEndpoints } from "./endpoints/paymentQueries";
import { buildLecturerSettingsEndpoints } from "./endpoints/lecturerSettings";
import { buildLecturerEndpoints } from "./endpoints/lecturer";
import { buildSettingsEndpoints } from "./endpoints/settings";
import { buildSubjectEndpoints } from "./endpoints/subjects";
import { buildSubscriptionEndpoints } from "./endpoints/subscriptions";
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
    ...buildLecturerSettingsEndpoints(builder),
    ...buildLecturerEndpoints(builder),
  }),
});

export const {
  useGetSubjectOptionsQuery,
  useLazyGetSubjectOptionsQuery,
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
  useGetPaperQuestionsQuery,
  useGetCachedModelPapersQuery,
  useGenerateModelPapersMutation,
  useGetSubjectPricingQuery,
  useGetSubjectAccessQuery,
  useGetMyUnlockedSubjectsQuery,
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
  useGetAdminSubjectOptionsQuery,
  useGetAdminPaymentsQuery,
  useGetAdminCreditPaymentsQuery,
  useSearchBySyllabusMutation,
  useGetMySearchInsightsQuery,
  useGetSearchInsightByIdQuery,
  useGetMySearchCreditsQuery,
  useGetSearchCreditPacksQuery,
  useGetAdminSearchCreditPacksQuery,
  useSaveSearchCreditPacksMutation,
  useCreateCreditOrderMutation,
  useVerifyCreditPaymentMutation,
  useGetPaywallSettingsQuery,
  useSavePaywallSettingsMutation,
  useGetMyAppRatingQuery,
  useSubmitAppRatingMutation,
  useGetMyFeedbackQuery,
  useSubmitFeedbackMutation,
  useGetAdminFeedbackSummaryQuery,
  useGetAdminFeedbackQuery,
  useGetAdminRatingsQuery,
  useGetMyPaymentQueriesQuery,
  useSubmitPaymentQueryMutation,
  useGetAdminPaymentQueriesQuery,
  useUpdateAdminPaymentQueryStatusMutation,
  useLazyGetAdminLinkedPaymentOrderQuery,
  useGetLecturerSettingsQuery,
  useSaveLecturerSettingsMutation,
  useGetLecturerProfileQuery,
  useGetMyLecturerSubjectsQuery,
  useGetMyLecturerPublishedCountQuery,
  useGetLecturerAnswersForReviewQuery,
  useGetMyLecturerAnswersQuery,
  useGetPublishedLecturerAnswersForQuestionQuery,
  useSubmitLecturerAnswerMutation,
  useReviseLecturerAnswerMutation,
  useSubmitLecturerReviewMutation,
  useToggleLecturerAnswerLikeMutation,
  useRecordLecturerAnswerViewMutation,
  useGetLecturerNotificationsQuery,
  useMarkLecturerNotificationsReadMutation,
  useAddLecturerAnswerCommentMutation,
  useGetAdminLecturersQuery,
  useUpdateAdminLecturerMutation,
  useGetAdminLecturerRoyaltiesQuery,
} = contentApi;
