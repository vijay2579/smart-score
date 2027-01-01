import { useEffect, useMemo, useRef } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import PageShell from "../components/core/PageShell";
import Loader from "../components/core/Loader";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import SubjectPaywall from "../components/core/SubjectPaywall";
import PaperViewer from "../components/core/PaperViewer";
import { usePaperArchive } from "../context/PaperArchiveContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetPapersForSubjectQuery } from "../store/contentApi";
import { ROUTES } from "../routes/paths";
import { examVariantLabel, formatPaperLabel } from "../utils/examVariant";
import { subjectDisplayName } from "../utils/subjectDisplay";
import { EMPTY_STATE } from "../styles/ui";
import "../styles/component/StudentDetailPages.scss";

export default function PaperViewerPage() {
  const { paperId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { subject } = useSelectedSubject();
  const { paper, setPaper } = usePaperArchive();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const isLocked = isPaidSubject && !hasAccess;
  const prevSubjectIdRef = useRef(subject?.id ?? null);

  const {
    data: papers = [],
    isFetching: papersLoading,
    isError: papersError,
    refetch: refetchPapers,
  } = useGetPapersForSubjectQuery(subject?.id, {
    skip: !subject?.id || isLocked,
  });

  // Legacy navigation state handoff (e.g. DashboardSubjectSpotlight) -> redirect to dedicated paper URL.
  useEffect(() => {
    if (isLocked) {
      setPaper(null);
      return;
    }

    const archivePaper = location.state?.archivePaper;
    if (!archivePaper?.id) return;
    setPaper(archivePaper);
    navigate(`${ROUTES.browsePaper}/${archivePaper.id}`, { replace: true, state: null });
  }, [isLocked, location.state, setPaper, navigate]);

  // If the student switches to a different subject while viewing a specific paper, return to the directory.
  useEffect(() => {
    const currentId = subject?.id ?? null;
    if (prevSubjectIdRef.current && currentId && prevSubjectIdRef.current !== currentId && paperId) {
      setPaper(null);
      navigate(ROUTES.browsePaper, { replace: true });
    }
    prevSubjectIdRef.current = currentId;
  }, [subject?.id, paperId, navigate, setPaper]);

  const activePaper = useMemo(() => {
    if (!paperId) return null;
    const fromList = papers.find((item) => String(item.id) === String(paperId));
    if (fromList) return fromList;
    if (paper && String(paper.id) === String(paperId)) return paper;
    return null;
  }, [paperId, papers, paper]);

  // Keep PaperArchiveContext synced with the active URL paper so GlobalFilterBar displays the right session.
  useEffect(() => {
    if (!paperId) {
      if (paper) setPaper(null);
      return;
    }
    if (activePaper && paper?.id !== activePaper.id) {
      setPaper(activePaper);
    }
  }, [paperId, activePaper, paper, setPaper]);

  const otherPapers = useMemo(
    () => papers.filter((item) => String(item.id) !== String(paperId)).slice(0, 6),
    [papers, paperId],
  );

  // Scroll to top cleanly when moving between directory and a specific paper.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [paperId]);

  if (subject && isLocked) {
    return (
      <PageShell>
        <SubjectPaywall
          subject={subject}
          pricing={pricing}
          fullLock
          title={`Unlock paper archive for ${subjectDisplayName(subject)}`}
          description="Browse every past exam session for this subject. Unlock once to pick any session and view the full question paper."
        />
      </PageShell>
    );
  }

  // Dedicated Question Paper page: /questions/browse-paper/:paperId
  // Works both from the Previous Papers directory and from cold shared links.
  if (paperId) {
    if (subject && !activePaper && papersLoading) {
      return (
        <PageShell>
          <div className="pred-analysis-page-loading" role="status" aria-live="polite">
            <Loader label="Loading question paper…" size="lg" />
          </div>
        </PageShell>
      );
    }

    const sharedTitle = searchParams.get("title")?.trim() || "";
    const sharedSession = searchParams.get("session")?.trim() || "";
    const resolvedPaper = activePaper ?? {
      id: paperId,
      session: sharedSession || null,
      year: null,
    };
    const resolvedSubject = activePaper && subject
      ? subject
      : {
          id: null,
          full_name: sharedTitle || "VTU Previous Question Paper",
          canonical_name: sharedTitle || "VTU Previous Question Paper",
        };
    const resolvedLabel = activePaper ? formatPaperLabel(activePaper) : sharedSession;
    const hasSubjectDirectory = Boolean(activePaper && subject);

    return (
      <PageShell>
        <div className="student-back-bar">
          <Link
            to={hasSubjectDirectory ? ROUTES.browsePaper : ROUTES.dashboard}
            className="student-back-btn"
            onClick={() => setPaper(null)}
          >
            {hasSubjectDirectory ? "← Back to all previous papers" : "← Explore all VTU subjects"}
          </Link>
          <span className="student-back-meta">
            {subjectDisplayName(resolvedSubject)}
            {resolvedLabel ? ` · ${resolvedLabel}` : ""}
          </span>
        </div>

        <AdSenseSlot placement="top" slotOrder={1} contextKey={`paper-top:${resolvedPaper.id}`} />

        <PaperViewer paperId={resolvedPaper.id} paper={resolvedPaper} subject={resolvedSubject} />

        {hasSubjectDirectory && otherPapers.length > 0 ? (
          <section className="student-related-strip" aria-label="More previous papers for this subject">
            <div className="student-related-strip__head">
              <h2 className="student-related-strip__title">
                More previous papers for {subjectDisplayName(subject)}
              </h2>
              <Link to={ROUTES.browsePaper} className="student-related-strip__all" onClick={() => setPaper(null)}>
                View all ({papers.length})
              </Link>
            </div>
            <div className="student-related-strip__grid">
              {otherPapers.map((item) => (
                <Link
                  key={item.id}
                  to={`${ROUTES.browsePaper}/${item.id}`}
                  className="student-related-strip__card"
                  onClick={() => setPaper(item)}
                >
                  <span className="student-related-strip__card-title">{formatPaperLabel(item)}</span>
                  <span className="student-related-strip__card-sub">
                    {item.total_questions ? `${item.total_questions} Qs →` : "Open →"}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <StudentStudyNextBar mode={hasSubjectDirectory ? "subject" : "general"} />
        <AdSenseSlot placement="bottom" slotOrder={3} contextKey={`paper-bottom:${resolvedPaper.id}`} />
      </PageShell>
    );
  }

  if (!subject) {
    return (
      <PageShell>
        <div className={EMPTY_STATE}>Select a subject to browse its previous question papers.</div>
      </PageShell>
    );
  }

  // Previous Papers Directory page: /questions/browse-paper
  return (
    <PageShell>
      {papersLoading ? (
        <div className="pred-analysis-page-loading" role="status" aria-live="polite">
          <Loader label="Loading previous papers…" size="lg" />
        </div>
      ) : papersError ? (
        <div className={EMPTY_STATE} role="alert">
          Couldn&apos;t load previous papers for this subject.
          <button
            type="button"
            onClick={refetchPapers}
            className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Try again
          </button>
        </div>
      ) : papers.length === 0 ? (
        <div className={EMPTY_STATE}>No processed previous papers found for {subjectDisplayName(subject)} yet.</div>
      ) : (
        <>
          <div className="student-directory-header">
            <div>
              <h1 className="student-directory-header__title">
                Previous Question Papers · {subjectDisplayName(subject)}
              </h1>
              <p className="student-directory-header__sub">
                Select any exam session below to open the full formatted question paper.
              </p>
            </div>
            <span className="student-directory-header__count">
              {papers.length} {papers.length === 1 ? "paper" : "papers"}
            </span>
          </div>

          <AdSenseSlot placement="top" slotOrder={1} contextKey={`paper-dir-top:${subject.id}`} />

          <ul className="student-directory-grid" aria-label="Available previous question papers">
            {papers.map((item, index) => {
              const variant = examVariantLabel(item.exam_variant);
              const showInfeedAfter = index === 5 && papers.length >= 7;
              return (
                <li key={item.id} className="contents">
                  <Link
                    to={`${ROUTES.browsePaper}/${item.id}`}
                    className="student-directory-card"
                    onClick={() => setPaper(item)}
                  >
                    <div className="student-directory-card__left">
                      <span className="student-directory-card__rank">{item.year || `#${index + 1}`}</span>
                      <div className="student-directory-card__body">
                        <p className="student-directory-card__title">{formatPaperLabel(item)}</p>
                        <div className="student-directory-card__meta">
                          {item.total_questions ? <span>{item.total_questions} questions</span> : null}
                          {variant ? <span className="student-directory-card__pill">{variant}</span> : null}
                        </div>
                      </div>
                    </div>
                    <span className="student-directory-card__arrow">Open →</span>
                  </Link>
                  {showInfeedAfter ? (
                    <div className="student-directory-grid__ad-row">
                      <AdSenseSlot
                        placement="infeed"
                        slotOrder={2}
                        contextKey={`paper-dir-mid:${subject.id}`}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <StudentStudyNextBar mode="subject" />
          <AdSenseSlot placement="bottom" slotOrder={3} contextKey={`paper-dir-bottom:${subject.id}`} />
        </>
      )}
    </PageShell>
  );
}
