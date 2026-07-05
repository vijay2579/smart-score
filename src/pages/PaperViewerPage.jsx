import PageShell from "../components/core/PageShell";
import { usePaperArchive } from "../context/PaperArchiveContext";
import PaperViewer from "../components/core/PaperViewer";
import ViewOriginalPaperLink from "../components/core/ViewOriginalPaperLink";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { EMPTY_STATE } from "../styles/ui";

function paperLabel(paper) {
  return `${paper.session} ${paper.year}`;
}

export default function PaperViewerPage() {
  const { subject } = useSelectedSubject();
  const { paper } = usePaperArchive();

  return (
    <PageShell>
      {!subject && <div className={EMPTY_STATE}>Select a subject to browse its papers.</div>}
      {subject && !paper && <div className={EMPTY_STATE}>Select a paper to view its questions.</div>}
      {subject && paper && (
        <>
          {paper.pdf_url && (
            <ViewOriginalPaperLink pdfUrl={paper.pdf_url} title={paperLabel(paper)} className="mb-3" />
          )}
          <PaperViewer paperId={paper.id} paper={paper} subject={subject} />
        </>
      )}
    </PageShell>
  );
}
