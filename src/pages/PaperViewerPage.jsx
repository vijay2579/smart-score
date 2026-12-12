import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import PageShell from "../components/core/PageShell";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { usePaperArchive } from "../context/PaperArchiveContext";
import PaperViewer from "../components/core/PaperViewer";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { subjectDisplayName } from "../utils/subjectDisplay";
import { EMPTY_STATE } from "../styles/ui";

export default function PaperViewerPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { subject } = useSelectedSubject();
  const { paper, setPaper } = usePaperArchive();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const isLocked = isPaidSubject && !hasAccess;

  useEffect(() => {
    if (isLocked) {
      setPaper(null);
      return;
    }

    const archivePaper = location.state?.archivePaper;
    if (!archivePaper?.id) return;
    setPaper(archivePaper);
    navigate(location.pathname, { replace: true, state: null });
  }, [isLocked, location.state, location.pathname, setPaper, navigate]);

  return (
    <PageShell>
      {!subject && <div className={EMPTY_STATE}>Select a subject to browse its papers.</div>}
      {subject && isLocked && (
        <SubjectPaywall
          subject={subject}
          pricing={pricing}
          fullLock
          title={`Unlock paper archive for ${subjectDisplayName(subject)}`}
          description="Browse every past exam session for this subject. Unlock once to pick any session and view the full question paper."
        />
      )}
      {subject && !isLocked && !paper && (
        <div className={EMPTY_STATE}>Select a session to view its questions.</div>
      )}
      {subject && !isLocked && paper && (
        <PaperViewer paperId={paper.id} paper={paper} subject={subject} />
      )}
    </PageShell>
  );
}
