import PageShell from "../components/core/PageShell";
import { usePaperArchive } from "../context/PaperArchiveContext";
import PaperViewer from "../components/core/PaperViewer";
import ViewOriginalPaperLink from "../components/core/ViewOriginalPaperLink";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { resolveQuestionPaperPdfUrl } from "../utils/questionPaperUrl";
import { formatPaperLabel } from "../utils/examVariant";
import { EMPTY_STATE } from "../styles/ui";

const paperLabel = formatPaperLabel;

export default function PaperViewerPage() {
  const { subject } = useSelectedSubject();
  const { paper } = usePaperArchive();
  const pdfUrl = paper ? resolveQuestionPaperPdfUrl(paper) : null;

  return (
    <PageShell>
      {!subject && <div className={EMPTY_STATE}>Select a subject to browse its papers.</div>}
      {subject && !paper && <div className={EMPTY_STATE}>Select a paper to view its questions.</div>}
      {subject && paper && (
        <>
          {pdfUrl && (
            <ViewOriginalPaperLink pdfUrl={pdfUrl} title={paperLabel(paper)} className="mb-3" />
          )}
          <PaperViewer paperId={paper.id} paper={paper} subject={subject} />
        </>
      )}
    </PageShell>
  );
}
