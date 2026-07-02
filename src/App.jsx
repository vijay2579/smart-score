import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { useAuth } from "./hooks/useAuth";
import AppLayout from "./layouts/AppLayout";
import AuthLayout from "./layouts/AuthLayout";
import SignInPage from "./pages/SignInPage";
import DetailsPage from "./pages/DetailsPage";
import Dashboard from "./components/Dashboard";
import MostAppearedQuestionsPage from "./pages/MostAppearedQuestionsPage";
import MostAskedTopicsPage from "./pages/MostAskedTopicsPage";
import MostAskedKeywordsPage from "./pages/MostAskedKeywordsPage";
import PredictedQuestionsPage from "./pages/PredictedQuestionsPage";
import PaperViewerPage from "./pages/PaperViewerPage";
import BookmarksPage from "./pages/BookmarksPage";
import LoadingScreen from "./components/core/LoadingScreen";
import GuestRoute from "./routes/GuestRoute";
import ProtectedRoute from "./routes/ProtectedRoute";
import RequireCompleteDetails from "./routes/RequireCompleteDetails";
import { ROUTES } from "./routes/paths";

function HomeRedirect() {
  const { session, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <Navigate to={session ? ROUTES.dashboard : ROUTES.signIn} replace />
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path={ROUTES.home} element={<HomeRedirect />} />

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path={ROUTES.signIn} element={<SignInPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path={ROUTES.details} element={<DetailsPage />} />

          <Route element={<RequireCompleteDetails />}>
            <Route path={ROUTES.dashboard} element={<Dashboard />} />
            <Route path={ROUTES.mostAppeared} element={<MostAppearedQuestionsPage />} />
            <Route path={ROUTES.mostTopics} element={<MostAskedTopicsPage />} />
            <Route path={ROUTES.mostKeywords} element={<MostAskedKeywordsPage />} />
            <Route path={ROUTES.predicted} element={<PredictedQuestionsPage />} />
            <Route path={ROUTES.browsePaper} element={<PaperViewerPage />} />
            <Route path={ROUTES.bookmarks} element={<BookmarksPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
    </Routes>
  );
}

function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
