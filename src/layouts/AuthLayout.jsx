import { Link, Outlet } from "react-router-dom";
import { ROUTES } from "../routes/paths";
import "../styles/component/AuthLayout.scss";

export default function AuthLayout() {
  return (
    <div className="auth-backdrop relative flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-8">
      <div className="text-center sm:absolute sm:top-8 sm:left-8 sm:text-left">
        <Link to={ROUTES.signIn} className="text-inherit no-underline">
          <h1 className="m-0 text-2xl font-bold text-blue-700 transition-colors hover:text-blue-800">
            Smart Score
          </h1>
        </Link>
        <p className="mt-1 text-sm text-slate-500">
          Exam prep powered by past paper intelligence
        </p>
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
        <Outlet />
      </div>
    </div>
  );
}
