import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import Loader from "../components/core/Loader";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import { useAuth } from "../context/AuthContext";
import { ROUTES } from "../routes/paths";
import { setPostLoginPath } from "../utils/postLoginPath";
import { fetchSharedReport, reportSharePath } from "../utils/reportShare";
import { groupQuestionsByModule } from "../utils/reportModules";
import "../styles/core/SmartScoreLogo.scss";
import "../styles/component/SharedReport.scss";

function questionPreview(text, max = 260) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function QuestionCard({ q, number, locked }) {
  return (
    <li className={`share-q${locked ? " share-q--locked" : ""}`}>
      <div className="share-q__top">
        <span className="share-q__num">Q{number}</span>
        {q.marks ? <span className="share-q__marks">{Number(q.marks)} marks</span> : null}
      </div>
      <p className="share-q__text">{questionPreview(q.question_text, locked ? 140 : 1000)}</p>
      {!locked && q.topic_name ? <p className="share-q__topic">{q.topic_name}</p> : null}
    </li>
  );
}

export default function SharedReportPage() {
  const { token } = useParams();
  const { session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  // loadingKey = token + signed-in state the data was fetched for; data for
  // a different key means we are (re)loading.
  const [state, setState] = useState({ loading: true, error: "", key: "" });
  const [activeModule, setActiveModule] = useState(0);

  const fetchKey = `${token}|${session?.user?.id ?? "anon"}`;
  const loading = authLoading || state.key !== fetchKey;

  useEffect(() => {
    let cancelled = false;
    const key = fetchKey;
    // Wait for the auth session so a signed-in visitor never flashes the preview.
    if (authLoading) return undefined;
    fetchSharedReport(token)
      .then((result) => {
        if (cancelled) return;
        if (!result) setState({ loading: false, error: "notfound", key });
        else {
          setData(result);
          setState({ loading: false, error: "", key });
        }
      })
      .catch((err) => {
        if (!cancelled) setState({ loading: false, error: err.message || "Couldn't load this shared report.", key });
      });
    return () => {
      cancelled = true;
    };
  }, [token, authLoading, session?.user?.id, fetchKey]);

  // Keep the browser tab / link title in sync (crawlers use the edge function).
  useEffect(() => {
    const prev = document.title;
    if (data) {
      document.title = `${data.subjectName} · ${data.questionCount || data.questions.length} Predicted Questions | Smart Score`;
      let meta = document.querySelector('meta[name="description"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("name", "description");
        document.head.appendChild(meta);
      }
      meta.setAttribute(
        "content",
        `Module-wise top predicted questions for ${data.subjectName} from VTU past papers, with model papers A & B.`,
      );
    } else if (!state.loading) {
      document.title = "Shared predicted questions | Smart Score";
    }
    return () => {
      document.title = prev;
    };
  }, [data, state.loading]);

  const groups = useMemo(() => (data ? groupQuestionsByModule(data.questions) : []), [data]);
  const locked = Boolean(data?.locked);
  const activeGroup = groups[activeModule] ?? groups[0];

  function goSignIn() {
    const next = reportSharePath(token);
    setPostLoginPath(next);
    navigate(`${ROUTES.signIn}?next=${encodeURIComponent(next)}`);
  }

  return (
    <div className="share-page">
      <header className="share-page__header">
        <Link to={session ? ROUTES.dashboard : ROUTES.signIn} className="share-page__brand" aria-label="Smart Score">
          <SmartScoreLogo markSize={26} />
          <span>Smart Score</span>
        </Link>
        {session ? (
          <Link to={ROUTES.dashboard} className="share-page__nav-link">Dashboard</Link>
        ) : (
          <button type="button" className="share-page__nav-link" onClick={goSignIn}>Sign in</button>
        )}
      </header>

      <main className="share-page__main">
        {loading && (
          <div className="share-page__center"><Loader label="Loading shared report…" size="md" /></div>
        )}

        {!loading && state.error === "notfound" && (
          <div className="share-page__empty">
            <h1>Link unavailable</h1>
            <p>This shared link is invalid, was turned off by its owner, or the shared report is unavailable.</p>
          </div>
        )}

        {!loading && state.error && state.error !== "notfound" && (
          <div className="share-page__empty">
            <h1>Couldn't load this report</h1>
            <p>{state.error}</p>
          </div>
        )}

        {!loading && data && (
          <>
            <section className="share-page__intro">
              <p className="share-page__eyebrow">Predicted questions · shared report</p>
              <h1>{data.subjectName}</h1>
              <p className="share-page__meta">
                {locked
                  ? `Preview: ${data.questions.length} of ${data.questionCount} questions shown`
                  : `All ${data.questions.length} predicted questions`}
              </p>
            </section>

            <AdSenseSlot placement="top" slotOrder={1} contextKey={`share-top:${token}`} />

            {locked && (
              <section className="share-page__cta">
                <div>
                  <h2>Unlock all {data.questionCount} questions</h2>
                  <p>Sign in to Smart Score to open the full shared question set in the app.</p>
                </div>
                <button type="button" className="share-page__cta-btn" onClick={goSignIn}>
                  Login to view all {data.questionCount}
                </button>
              </section>
            )}

            <div className="share-modules" role="tablist" aria-label="Modules">
              {groups.map((g, i) => (
                <button
                  key={g.unit}
                  type="button"
                  role="tab"
                  aria-selected={i === activeModule}
                  className={`share-modules__tab${i === activeModule ? " is-active" : ""}`}
                  onClick={() => setActiveModule(i)}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {activeGroup && (
              <section className="share-module">
                <h2 className="share-module__title">{activeGroup.label}</h2>
                <ol className="share-module__list" start={1}>
                  {activeGroup.items.map((q, i) => (
                    <QuestionCard key={q.id || `${activeGroup.unit}-${i}`} q={q} number={i + 1} locked={locked} />
                  ))}
                </ol>
                <AdSenseSlot
                  placement="infeed"
                  slotOrder={2}
                  contextKey={`share-mid:${token}:${activeGroup.unit}`}
                />
                {locked && (
                  <div className="share-locked" aria-label="Locked questions">
                    <ul className="share-locked__list" aria-hidden="true">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <li key={i} className="share-locked__fake" />
                      ))}
                    </ul>
                    <div className="share-locked__overlay">
                      <svg className="share-locked__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <rect x="4" y="11" width="16" height="10" rx="2" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </svg>
                      <p>{Math.max(0, (data.questionCount / 5) - activeGroup.items.length) > 0
                        ? `+${Math.round(Math.max(0, (data.questionCount / 5) - activeGroup.items.length))} more questions in this module`
                        : "More questions in this module"}</p>
                      <button type="button" className="share-page__cta-btn" onClick={goSignIn}>
                        Login to view all {data.questionCount}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {locked && (
              <section className="share-page__cta share-page__cta--bottom">
                <div>
                  <h2>Study smarter with Smart Score</h2>
                  <p>Past-paper analytics, predicted questions, and model papers for your subjects.</p>
                </div>
                <button type="button" className="share-page__cta-btn" onClick={goSignIn}>Sign in to continue</button>
              </section>
            )}

            <StudentStudyNextBar mode="general" />
            <AdSenseSlot placement="bottom" slotOrder={3} contextKey={`share-bottom:${token}`} />
          </>
        )}
      </main>
    </div>
  );
}
