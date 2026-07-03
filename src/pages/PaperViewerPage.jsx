import { useState } from "react";
import PaperPicker from "../components/core/PaperPicker";
import PaperViewer from "../components/core/PaperViewer";
import SubjectAccessBadge from "../components/core/SubjectAccessBadge";
import SubjectPicker from "../components/core/SubjectPicker";
import ViewOriginalPaperLink from "../components/core/ViewOriginalPaperLink";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { FREE_PAPERS_COUNT, useSubjectAccess } from "../hooks/useSubjectAccess";
import { EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

function paperLabel(paper) {
  return `${paper.session} ${paper.year}`;
}

export default function PaperViewerPage() {
  const { subject } = useSelectedSubject();
  const [paper, setPaper] = useState(null);
  const { hasAccess, isPaidSubject } = useSubjectAccess(subject?.id);
  const isLocked = isPaidSubject && !hasAccess;

  return (
    <div className={PAGE_CONTAINER}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <SubjectPicker onChange={() => setPaper(null)} className="flex-1" />
        <PaperPicker
          subjectId={subject?.id}
          onChange={setPaper}
          limit={isLocked ? FREE_PAPERS_COUNT : undefined}
          className="flex-1"
        />
      </div>
      {subject && (
        <div className="mt-2">
          <SubjectAccessBadge subjectId={subject.id} />
        </div>
      )}

      <div className="mt-6">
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
    </div>
  );
}
