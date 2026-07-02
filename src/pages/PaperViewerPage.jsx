import { useState } from "react";
import PaperPicker from "../components/core/PaperPicker";
import PaperViewer from "../components/core/PaperViewer";
import SubjectPicker from "../components/core/SubjectPicker";
import ViewOriginalPaperLink from "../components/core/ViewOriginalPaperLink";
import { EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

function paperLabel(paper) {
  return `${paper.session} ${paper.year}`;
}

export default function PaperViewerPage() {
  const [subject, setSubject] = useState(null);
  const [paper, setPaper] = useState(null);

  return (
    <div className={PAGE_CONTAINER}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <SubjectPicker
          onChange={(value) => {
            setSubject(value);
            setPaper(null);
          }}
          className="flex-1"
        />
        <PaperPicker subjectId={subject?.id} onChange={setPaper} className="flex-1" />
      </div>

      <div className="mt-6">
        {!subject && <div className={EMPTY_STATE}>Pick a subject above to browse its papers.</div>}
        {subject && !paper && <div className={EMPTY_STATE}>Pick a paper above to view its questions.</div>}
        {subject && paper && (
          <>
            {paper.pdf_url && (
              <ViewOriginalPaperLink pdfUrl={paper.pdf_url} title={paperLabel(paper)} className="mb-3" />
            )}
            <PaperViewer paperId={paper.id} />
          </>
        )}
      </div>
    </div>
  );
}
