import { usePaperArchive } from "../hooks/usePaperArchive";
import PaperViewer from "../components/core/PaperViewer";
import ViewOriginalPaperLink from "../components/core/ViewOriginalPaperLink";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { EMPTY_STATE, PAGE_SHELL } from "../styles/ui";

function paperLabel(paper) {
  return `${paper.session} ${paper.year}`;
}

export default function PaperViewerPage() {
  const { subject } = useSelectedSubject();
  const { paper } = usePaperArchive();

  return (
    <div className={PAGE_SHELL}>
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
    </div>
  );
}
