import { Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { PageAccessProvider } from "./context/PageAccessContext";
import { SelectedSubjectProvider } from "./context/SelectedSubjectContext";
import { QuestionFiltersProvider } from "./context/QuestionFiltersContext";
import { PaperArchiveProvider } from "./context/PaperArchiveContext";
import { ToastProvider } from "./context/ToastContext";
import { UpgradeModalProvider } from "./context/UpgradeModalContext";
import { PaymentHelpProvider } from "./context/PaymentHelpContext";
import { FeedbackProvider } from "./context/FeedbackContext";
import { OnboardingTourProvider } from "./context/OnboardingTourContext";
import { SyllabusSearchAlertProvider } from "./context/SyllabusSearchAlertContext";
import { PaywallSettingsProvider } from "./context/PaywallSettingsContext";
import { AdSenseProvider } from "./context/AdSenseContext";
import { CookieConsentProvider } from "./context/CookieConsentContext";
import ConnectivityListener from "./components/core/ConnectivityListener";
import GuestAccountState from "./components/core/GuestAccountState";
import TrafficTracker from "./components/core/TrafficTracker";
import StudentRouteMeta from "./components/core/StudentRouteMeta";
import AppErrorBoundary from "./components/core/AppErrorBoundary";
import AppLayout from "./layouts/AppLayout";
import AuthLayout from "./layouts/AuthLayout";
import LegalLayout from "./layouts/LegalLayout";
import StudentPageGuard from "./routes/StudentPageGuard";
import SignInPage from "./pages/SignInPage";
import DetailsPage from "./pages/DetailsPage";
import PublicOverviewPage from "./pages/PublicOverviewPage";
import SubscriptionsPage from "./pages/SubscriptionsPage";
import NotFoundPage from "./pages/NotFoundPage";
import LoadingScreen from "./components/core/LoadingScreen";
import GuestRoute from "./routes/GuestRoute";
import ProtectedRoute from "./routes/ProtectedRoute";
import RequireAdmin from "./routes/RequireAdmin";
import { ROUTES } from "./routes/paths";
import { lazyWithRetry } from "./utils/lazyWithRetry";
import AboutPage from "./pages/AboutPage";
import ContactPage from "./pages/ContactPage";
import CookieConsentBanner from "./components/core/CookieConsentBanner";

const MostAppearedQuestionsPage = lazyWithRetry(() => import("./pages/MostAppearedQuestionsPage"));
const PredictionAnalysisPage = lazyWithRetry(() => import("./pages/PredictionAnalysisPage"));
const MostAskedTopicsPage = lazyWithRetry(() => import("./pages/MostAskedTopicsPage"));
const MostAskedKeywordsPage = lazyWithRetry(() => import("./pages/MostAskedKeywordsPage"));
const PredictedQuestionsPage = lazyWithRetry(() => import("./pages/PredictedQuestionsPage"));
const PredictedQuestionWaysPage = lazyWithRetry(() => import("./pages/PredictedQuestionWaysPage"));
const PredictedQuestionAnswerPage = lazyWithRetry(() => import("./pages/PredictedQuestionAnswerPage"));
const PaperViewerPage = lazyWithRetry(() => import("./pages/PaperViewerPage"));
const QuestionAppearancesPage = lazyWithRetry(() => import("./pages/QuestionAppearancesPage"));
const BookmarksPage = lazyWithRetry(() => import("./pages/BookmarksPage"));
const SyllabusSearchPage = lazyWithRetry(() => import("./pages/SyllabusSearchPage"));
const InsightsPage = lazyWithRetry(() => import("./pages/InsightsPage"));
const InsightReportPage = lazyWithRetry(() => import("./pages/InsightReportPage"));
const SharedReportPage = lazyWithRetry(() => import("./pages/SharedReportPage"));
const CompareQuestionPaperPage = lazyWithRetry(() => import("./pages/CompareQuestionPaperPage"));
const VtuResultsPage = lazyWithRetry(() => import("./pages/VtuResultsPage"));
const CgpaCalculatorPage = lazyWithRetry(() => import("./pages/CgpaCalculatorPage"));
const AdminUsersPage = lazyWithRetry(() => import("./pages/admin/AdminUsersPage"));
const AdminPaymentsPage = lazyWithRetry(() => import("./pages/admin/AdminPaymentsPage"));
const AdminCreditPaymentsPage = lazyWithRetry(() => import("./pages/admin/AdminCreditPaymentsPage"));
const AdminAiToolsPage = lazyWithRetry(() => import("./pages/admin/AdminAiToolsPage"));
const AdminPaperPredictionsPage = lazyWithRetry(() => import("./pages/admin/AdminPaperPredictionsPage"));
const AdminInsightsPage = lazyWithRetry(() => import("./pages/admin/AdminInsightsPage"));
const AdminSettingsPage = lazyWithRetry(() => import("./pages/admin/AdminSettingsPage"));
const AdminFeedbackPage = lazyWithRetry(() => import("./pages/admin/AdminFeedbackPage"));
const AdminPaperIssuesPage = lazyWithRetry(() => import("./pages/admin/AdminPaperIssuesPage"));
const AdminReprocessQueuePage = lazyWithRetry(() => import("./pages/admin/AdminReprocessQueuePage"));
const AdminAiSettingsPage = lazyWithRetry(() => import("./pages/admin/AdminAiSettingsPage"));
const AdminPaperCoveragePage = lazyWithRetry(() => import("./pages/admin/AdminPaperCoveragePage"));
const AdminUserActivityPage = lazyWithRetry(() => import("./pages/admin/AdminUserActivityPage"));
const AdminPaperContributionsPage = lazyWithRetry(() => import("./pages/admin/AdminPaperContributionsPage"));
const AdminImportPapersPage = lazyWithRetry(() => import("./pages/admin/AdminImportPapersPage"));
const AdminSecurityEventsPage = lazyWithRetry(() => import("./pages/admin/AdminSecurityEventsPage"));
const AdminShareLinksPage = lazyWithRetry(() => import("./pages/admin/AdminShareLinksPage"));
const AdminTrafficPage = lazyWithRetry(() => import("./pages/admin/AdminTrafficPage"));
const AdminCommonSubjectsPage = lazyWithRetry(() => import("./pages/admin/AdminCommonSubjectsPage"));
const PrivacyPolicyPage = lazyWithRetry(() => import("./pages/PrivacyPolicyPage"));
const TermsPage = lazyWithRetry(() => import("./pages/TermsPage"));
const RefundPolicyPage = lazyWithRetry(() => import("./pages/RefundPolicyPage"));

function HomeRedirect() {
  return <Navigate to={ROUTES.dashboard} replace />;
}

function LazyPage({ component: Page }) {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Page />
    </Suspense>
  );
}

function GuestPersonalPage({ component: Page, title, description }) {
  return (
    <GuestAccountState title={title} description={description}>
      <LazyPage component={Page} />
    </GuestAccountState>
  );
}

function AdminLazyPage({ component: Page }) {
  return <LazyPage component={Page} />;
}

function AppRoutes() {
  return (
    <>
      {/* Counts every page view (anonymous or signed in) for Admin → Traffic. */}
      <TrafficTracker />
      <StudentRouteMeta />
    <Routes>
      <Route path={ROUTES.home} element={<HomeRedirect />} />

      <Route element={<LegalLayout />}>
        <Route path={ROUTES.about} element={<AboutPage />} />
        <Route path={ROUTES.contact} element={<ContactPage />} />
        <Route path={ROUTES.privacyPolicy} element={<LazyPage component={PrivacyPolicyPage} />} />
        <Route path={ROUTES.terms} element={<LazyPage component={TermsPage} />} />
        <Route path={ROUTES.refundPolicy} element={<LazyPage component={RefundPolicyPage} />} />
      </Route>

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path={ROUTES.signIn} element={<SignInPage />} />
          <Route path={ROUTES.adminSignIn} element={<SignInPage administratorOnly />} />
        </Route>
      </Route>

      <Route element={<AppLayout />}>
        <Route element={<StudentPageGuard />}>
          {/* Shared predicted-questions links render inside the app shell
              (header + sidebar + scrollable content) for guests and users. */}
          <Route path={ROUTES.shareReport} element={<LazyPage component={SharedReportPage} />} />
          <Route path={ROUTES.dashboard} element={<PublicOverviewPage />} />

          <Route path={ROUTES.details} element={<GuestPersonalPage component={DetailsPage} title="Your profile details" description="Sign in to view and update your personal student details." />} />
          <Route path={ROUTES.subscriptions} element={<GuestPersonalPage component={SubscriptionsPage} title="Your subscriptions" description="Sign in to view your purchases and manage account access." />} />
          <Route path={ROUTES.bookmarks} element={<GuestPersonalPage component={BookmarksPage} title="Your starred questions" description="Sign in to save questions and revisit your personal study list." />} />
          <Route path={ROUTES.insights} element={<LazyPage component={InsightsPage} />} />
          <Route path={`${ROUTES.insights}/:reportId`} element={<LazyPage component={InsightReportPage} />} />
          <Route path={ROUTES.compareQuestionPaper} element={<LazyPage component={CompareQuestionPaperPage} />} />
          <Route path={ROUTES.vtuResults} element={<GuestPersonalPage component={VtuResultsPage} title="Your VTU results" description="Sign in to view result lookups saved to your account." />} />

          <Route path={ROUTES.cgpaCalculator} element={<LazyPage component={CgpaCalculatorPage} />} />
          <Route path={ROUTES.mostAppeared} element={<LazyPage component={MostAppearedQuestionsPage} />} />
          <Route path={ROUTES.predictionAnalysis} element={<LazyPage component={PredictionAnalysisPage} />} />
          <Route path={ROUTES.mostTopics} element={<LazyPage component={MostAskedTopicsPage} />} />
          <Route path={`${ROUTES.mostTopics}/:topicId`} element={<LazyPage component={MostAskedTopicsPage} />} />
          <Route path={ROUTES.mostKeywords} element={<LazyPage component={MostAskedKeywordsPage} />} />
          <Route path={`${ROUTES.mostKeywords}/:keyword`} element={<LazyPage component={MostAskedKeywordsPage} />} />
          <Route path={ROUTES.predicted} element={<LazyPage component={PredictedQuestionsPage} />} />
          <Route path={`${ROUTES.predicted}/:questionId/ways`} element={<LazyPage component={PredictedQuestionWaysPage} />} />
          <Route path={`${ROUTES.predicted}/:questionId/answer`} element={<LazyPage component={PredictedQuestionAnswerPage} />} />
          <Route path={ROUTES.browsePaper} element={<LazyPage component={PaperViewerPage} />} />
          <Route path={`${ROUTES.browsePaper}/:paperId`} element={<LazyPage component={PaperViewerPage} />} />
          <Route path={`${ROUTES.questionAppearances}/:questionId`} element={<LazyPage component={QuestionAppearancesPage} />} />
          <Route path={ROUTES.syllabusSearch} element={<LazyPage component={SyllabusSearchPage} />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<Navigate to={ROUTES.adminInsights} replace />} />
            <Route path={ROUTES.adminUsers} element={<AdminLazyPage component={AdminUsersPage} />} />
            <Route path={ROUTES.adminPayments} element={<AdminLazyPage component={AdminPaymentsPage} />} />
            <Route path={ROUTES.adminCreditPayments} element={<AdminLazyPage component={AdminCreditPaymentsPage} />} />
            <Route path={ROUTES.adminAiTools} element={<AdminLazyPage component={AdminAiToolsPage} />} />
            <Route path={ROUTES.adminPaperPredictions} element={<AdminLazyPage component={AdminPaperPredictionsPage} />} />
            <Route path={ROUTES.adminInsights} element={<AdminLazyPage component={AdminInsightsPage} />} />
            <Route path={ROUTES.adminSettings} element={<AdminLazyPage component={AdminSettingsPage} />} />
            <Route path={ROUTES.adminFeedback} element={<AdminLazyPage component={AdminFeedbackPage} />} />
            <Route path={ROUTES.adminPaperIssues} element={<AdminLazyPage component={AdminPaperIssuesPage} />} />
            <Route path={ROUTES.adminReprocessQueue} element={<AdminLazyPage component={AdminReprocessQueuePage} />} />
            <Route path={ROUTES.adminAiModels} element={<AdminLazyPage component={AdminAiSettingsPage} />} />
            <Route path={ROUTES.adminPaperCoverage} element={<AdminLazyPage component={AdminPaperCoveragePage} />} />
            <Route path={ROUTES.adminImportPapers} element={<AdminLazyPage component={AdminImportPapersPage} />} />
            <Route path={ROUTES.adminPaperContributions} element={<AdminLazyPage component={AdminPaperContributionsPage} />} />
            <Route path={ROUTES.adminShareLinks} element={<AdminLazyPage component={AdminShareLinksPage} />} />
            <Route path={ROUTES.adminSecurityEvents} element={<AdminLazyPage component={AdminSecurityEventsPage} />} />
            <Route path={ROUTES.adminUserActivity} element={<AdminLazyPage component={AdminUserActivityPage} />} />
            <Route path={ROUTES.adminCommonSubjects} element={<AdminLazyPage component={AdminCommonSubjectsPage} />} />
            <Route path={ROUTES.adminTraffic} element={<AdminLazyPage component={AdminTrafficPage} />} />
          </Route>
        </Route>
      </Route>

      <Route path={ROUTES.legacySignIn} element={<Navigate to={ROUTES.dashboard} replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </>
  );
}

function App() {
  return (
    <ToastProvider>
      <ConnectivityListener />
      <AuthProvider>
        <PageAccessProvider>
          <PaywallSettingsProvider>
            <OnboardingTourProvider>
              <SelectedSubjectProvider>
                <SyllabusSearchAlertProvider>
                  <QuestionFiltersProvider>
                    <PaperArchiveProvider>
                      <UpgradeModalProvider>
                        <PaymentHelpProvider>
                          <FeedbackProvider>
                            <CookieConsentProvider>
                              <AdSenseProvider>
                                <AppErrorBoundary>
                                  <AppRoutes />
                                  <CookieConsentBanner />
                                </AppErrorBoundary>
                              </AdSenseProvider>
                            </CookieConsentProvider>
                          </FeedbackProvider>
                        </PaymentHelpProvider>
                      </UpgradeModalProvider>
                    </PaperArchiveProvider>
                  </QuestionFiltersProvider>
                </SyllabusSearchAlertProvider>
              </SelectedSubjectProvider>
            </OnboardingTourProvider>
          </PaywallSettingsProvider>
        </PageAccessProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
