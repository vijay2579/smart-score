import { lazy, Suspense } from "react";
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
import ConnectivityListener from "./components/core/ConnectivityListener";
import GuestAccountState from "./components/core/GuestAccountState";
import TrafficTracker from "./components/core/TrafficTracker";
import StudentRouteMeta from "./components/core/StudentRouteMeta";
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

const MostAppearedQuestionsPage = lazy(() => import("./pages/MostAppearedQuestionsPage"));
const PredictionAnalysisPage = lazy(() => import("./pages/PredictionAnalysisPage"));
const MostAskedTopicsPage = lazy(() => import("./pages/MostAskedTopicsPage"));
const MostAskedKeywordsPage = lazy(() => import("./pages/MostAskedKeywordsPage"));
const PredictedQuestionsPage = lazy(() => import("./pages/PredictedQuestionsPage"));
const PaperViewerPage = lazy(() => import("./pages/PaperViewerPage"));
const BookmarksPage = lazy(() => import("./pages/BookmarksPage"));
const SyllabusSearchPage = lazy(() => import("./pages/SyllabusSearchPage"));
const InsightsPage = lazy(() => import("./pages/InsightsPage"));
const InsightReportPage = lazy(() => import("./pages/InsightReportPage"));
const SharedReportPage = lazy(() => import("./pages/SharedReportPage"));
const CompareQuestionPaperPage = lazy(() => import("./pages/CompareQuestionPaperPage"));
const VtuResultsPage = lazy(() => import("./pages/VtuResultsPage"));
const CgpaCalculatorPage = lazy(() => import("./pages/CgpaCalculatorPage"));
const AdminUsersPage = lazy(() => import("./pages/admin/AdminUsersPage"));
const AdminPaymentsPage = lazy(() => import("./pages/admin/AdminPaymentsPage"));
const AdminCreditPaymentsPage = lazy(() => import("./pages/admin/AdminCreditPaymentsPage"));
const AdminAiToolsPage = lazy(() => import("./pages/admin/AdminAiToolsPage"));
const AdminPaperPredictionsPage = lazy(() => import("./pages/admin/AdminPaperPredictionsPage"));
const AdminInsightsPage = lazy(() => import("./pages/admin/AdminInsightsPage"));
const AdminSettingsPage = lazy(() => import("./pages/admin/AdminSettingsPage"));
const AdminFeedbackPage = lazy(() => import("./pages/admin/AdminFeedbackPage"));
const AdminPaperIssuesPage = lazy(() => import("./pages/admin/AdminPaperIssuesPage"));
const AdminReprocessQueuePage = lazy(() => import("./pages/admin/AdminReprocessQueuePage"));
const AdminAiSettingsPage = lazy(() => import("./pages/admin/AdminAiSettingsPage"));
const AdminPaperCoveragePage = lazy(() => import("./pages/admin/AdminPaperCoveragePage"));
const AdminUserActivityPage = lazy(() => import("./pages/admin/AdminUserActivityPage"));
const AdminPaperContributionsPage = lazy(() => import("./pages/admin/AdminPaperContributionsPage"));
const AdminImportPapersPage = lazy(() => import("./pages/admin/AdminImportPapersPage"));
const AdminSecurityEventsPage = lazy(() => import("./pages/admin/AdminSecurityEventsPage"));
const AdminShareLinksPage = lazy(() => import("./pages/admin/AdminShareLinksPage"));
const AdminTrafficPage = lazy(() => import("./pages/admin/AdminTrafficPage"));
const AdminCommonSubjectsPage = lazy(() => import("./pages/admin/AdminCommonSubjectsPage"));
const PrivacyPolicyPage = lazy(() => import("./pages/PrivacyPolicyPage"));
const TermsPage = lazy(() => import("./pages/TermsPage"));
const RefundPolicyPage = lazy(() => import("./pages/RefundPolicyPage"));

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
        <Route path={ROUTES.privacyPolicy} element={<LazyPage component={PrivacyPolicyPage} />} />
        <Route path={ROUTES.terms} element={<LazyPage component={TermsPage} />} />
        <Route path={ROUTES.refundPolicy} element={<LazyPage component={RefundPolicyPage} />} />
      </Route>

      <Route path={ROUTES.shareReport} element={<LazyPage component={SharedReportPage} />} />

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path={ROUTES.signIn} element={<SignInPage />} />
          <Route path={ROUTES.adminSignIn} element={<SignInPage administratorOnly />} />
        </Route>
      </Route>

      <Route element={<AppLayout />}>
        <Route element={<StudentPageGuard />}>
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
          <Route path={ROUTES.browsePaper} element={<LazyPage component={PaperViewerPage} />} />
          <Route path={`${ROUTES.browsePaper}/:paperId`} element={<LazyPage component={PaperViewerPage} />} />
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
                            <AdSenseProvider>
                              <AppRoutes />
                            </AdSenseProvider>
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
