import { Link, Outlet } from "react-router-dom";
import { ROUTES } from "../routes/paths";
import "../styles/component/AuthLayout.scss";

function TargetIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ClockIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

function TrendingUpIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  );
}

// The pitch shown alongside the sign-in card — kept short and
// scannable since it's competing with the actual login action.
const HIGHLIGHTS = [
  {
    icon: TargetIcon,
    title: "Spot the patterns",
    description:
      "Years of past papers, decoded — see exactly which questions your professors love to repeat.",
  },
  {
    icon: ClockIcon,
    title: "Study smarter, not longer",
    description: "Skip the guesswork. Revise the topics most likely to show up, first.",
  },
  {
    icon: TrendingUpIcon,
    title: "Walk in confident",
    description: "Know your syllabus's hotspots before anyone else in class does.",
  },
];

export default function AuthLayout() {
  return (
    <div className="auth-backdrop relative flex min-h-screen flex-col items-center justify-center gap-10 px-4 py-8 lg:flex-row lg:justify-center lg:gap-20 lg:px-16">
      <div className="hidden max-w-md lg:block">
        <Link to={ROUTES.signIn} className="text-inherit no-underline">
          <h1 className="m-0 text-2xl font-bold text-blue-700 transition-colors hover:text-blue-800">
            Smart Score
          </h1>
        </Link>

        <h2 className="mt-6 text-4xl font-extrabold leading-tight text-slate-900">
          Ace exams with the questions that actually matter.
        </h2>
        <p className="mt-4 text-lg text-slate-600">
          Smart Score turns years of past question papers into your personal
          exam cheat sheet — minus the cheating.
        </p>

        <ul className="mt-10 space-y-6">
          {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
            <li key={title} className="flex items-start gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <p className="font-semibold text-slate-900">{title}</p>
                <p className="mt-0.5 text-sm text-slate-600">{description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="w-full max-w-md">
        <div className="mb-6 text-center lg:hidden">
          <Link to={ROUTES.signIn} className="text-inherit no-underline">
            <h1 className="m-0 text-2xl font-bold text-blue-700 transition-colors hover:text-blue-800">
              Smart Score
            </h1>
          </Link>
          <p className="mt-1 text-sm text-slate-500">
            Ace exams with the questions that actually matter.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
