import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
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
import ConnectivityListener from "./components/core/ConnectivityListener";
import AppLayout from "./layouts/AppLayout";
import AuthLayout from "./layouts/AuthLayout";
import LegalLayout from "./layouts/LegalLayout";
import SignInPage from "./pages/SignInPage";
import DetailsPage from "./pages/DetailsPage";
import PublicOverviewPage from "./pages/PublicOverviewPage";
import SubscriptionsPage from "./pages/SubscriptionsPage";
import NotFoundPage from "./pages/NotFoundPage";
import LoadingScreen from "./components/core/LoadingScreen";
import GuestRoute from "./routes/GuestRoute";
import ProtectedRoute from "./routes/ProtectedRoute";
import RequireAdmin from "./routes/RequireAdmin";
import RequireCompleteDetails from "./routes/RequireCompleteDetails";
import { ROUTES } from "./routes/paths";

// Lazily loaded: each of these pulls in a chunky library on top of its
// own code (recharts for keywords, pdf.js for the paper viewer), so
// keeping them out of the main bundle means signing in/browsing the
// dashboard doesn't pay for charts or PDF rendering it never uses.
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
const AdminCommonSubjectsPage = lazy(() => import("./pages/admin/AdminCommonSubjectsPage"));
const PrivacyPolicyPage = lazy(() => import("./pages/PrivacyPolicyPage"));
const TermsPage = lazy(() => import("./pages/TermsPage"));
const RefundPolicyPage = lazy(() => import("./pages/RefundPolicyPage"));

function HomeRedirect() {
  return <Navigate to={ROUTES.dashboard} replace />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path={ROUTES.home} element={<HomeRedirect />} />
      <Route path={ROUTES.dashboard} element={<PublicOverviewPage />} />
      <Route path={ROUTES.legacySignIn} element={<Navigate to={ROUTES.dashboard} replace />} />

      {/* Public legal pages — accessible whether signed in or not
          (Razorpay/compliance requires these to be reachable without
          an account). */}
      <Route element={<LegalLayout />}>
        <Route
          path={ROUTES.privacyPolicy}
          element={
            <Suspense fallback={<LoadingScreen />}>
              <PrivacyPolicyPage />
            </Suspense>
          }
        />
        <Route
          path={ROUTES.terms}
          element={
            <Suspense fallback={<LoadingScreen />}>
              <TermsPage />
            </Suspense>
          }
        />
        <Route
          path={ROUTES.refundPolicy}
          element={
            <Suspense fallback={<LoadingScreen />}>
              <RefundPolicyPage />
            </Suspense>
          }
        />
      </Route>

      <Route
        path={ROUTES.shareReport}
        element={
          <Suspense fallback={<LoadingScreen />}>
            <SharedReportPage />
          </Suspense>
        }
      />

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path={ROUTES.signIn} element={<SignInPage />} />
          <Route path={ROUTES.adminSignIn} element={<SignInPage administratorOnly />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path={ROUTES.details} element={<DetailsPage />} />

          <Route element={<RequireCompleteDetails />}>
            <Route path={ROUTES.subscriptions} element={<SubscriptionsPage />} />
            <Route
              path={ROUTES.mostAppeared}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <MostAppearedQuestionsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.predictionAnalysis}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <PredictionAnalysisPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.mostTopics}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <MostAskedTopicsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.mostKeywords}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <MostAskedKeywordsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.predicted}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <PredictedQuestionsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.browsePaper}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <PaperViewerPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.bookmarks}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <BookmarksPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.syllabusSearch}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <SyllabusSearchPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.insights}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <InsightsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.compareQuestionPaper}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <CompareQuestionPaperPage />
                </Suspense>
              }
            />
            <Route
              path={`${ROUTES.insights}/:reportId`}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <InsightReportPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.vtuResults}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <VtuResultsPage />
                </Suspense>
              }
            />
          </Route>

          <Route element={<RequireAdmin />}>
            {/* /admin alone is easy to type/guess — alias it to the
                actual admin page instead of falling through to the
                catch-all route below (which would bounce to /dashboard). */}
            <Route path="/admin" element={<Navigate to={ROUTES.adminInsights} replace />} />
            <Route
              path={ROUTES.adminUsers}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminUsersPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminPayments}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminPaymentsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminCreditPayments}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminCreditPaymentsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminAiTools}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminAiToolsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminPaperPredictions}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminPaperPredictionsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminInsights}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminInsightsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminSettings}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminSettingsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminFeedback}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminFeedbackPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminPaperIssues}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminPaperIssuesPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminReprocessQueue}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminReprocessQueuePage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminAiModels}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminAiSettingsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminPaperCoverage}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminPaperCoveragePage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminImportPapers}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminImportPapersPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminPaperContributions}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminPaperContributionsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminShareLinks}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminShareLinksPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminSecurityEvents}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminSecurityEventsPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminUserActivity}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminUserActivityPage />
                </Suspense>
              }
            />
            <Route
              path={ROUTES.adminCommonSubjects}
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <AdminCommonSubjectsPage />
                </Suspense>
              }
            />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function App() {
  return (
    <ToastProvider>
      <ConnectivityListener />
      <AuthProvider>
        <PaywallSettingsProvider>
          <OnboardingTourProvider>
            <SelectedSubjectProvider>
              <SyllabusSearchAlertProvider>
              <QuestionFiltersProvider>
                <PaperArchiveProvider>
                  <UpgradeModalProvider>
                  <PaymentHelpProvider>
                  <FeedbackProvider>
                    <AppRoutes />
                  </FeedbackProvider>
                  </PaymentHelpProvider>
                  </UpgradeModalProvider>
                </PaperArchiveProvider>
              </QuestionFiltersProvider>
              </SyllabusSearchAlertProvider>
            </SelectedSubjectProvider>
          </OnboardingTourProvider>
        </PaywallSettingsProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
