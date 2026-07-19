import { parseQuestionContent } from "../../utils/questionContent";
import { resolveQuestionPaperPdfUrl } from "../../utils/questionPaperUrl";
import { questionNeedsPdfUrl } from "../../utils/questionFigures";
import {
  collectQuestionTables,
  proseWithoutTables,
  splitTextAndTables,
} from "../../utils/questionTables";
import { useGetQuestionAppearancesQuery } from "../../store/contentApi";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { isSubjectPreviewLocked } from "../../utils/subjectAccessDisplay";
import QuestionMediaRow from "./QuestionMediaRow";
import QuestionMathText from "./QuestionMathText";

const TEXT_SIZE = {
  sm: "text-sm font-medium text-slate-900",
  xs: "text-xs leading-relaxed text-slate-600",
};

const NORMAL_TEXT_SIZE = {
  sm: "text-sm font-normal text-slate-900",
  xs: "text-xs leading-relaxed font-normal text-slate-600",
};

const LABEL_SIZE = {
  sm: "text-sm font-semibold text-slate-500",
  xs: "text-xs font-semibold text-slate-400",
};

const LABEL_WIDTH = {
  sm: "w-6",
  xs: "w-5",
};

const MARKS_SIZE = {
  sm: "text-xs font-semibold text-slate-500",
  xs: "text-[11px] font-semibold text-slate-400",
};

function resolveReferencePdfUrl(pdfUrl, appearances) {
  if (pdfUrl) return pdfUrl;

  for (const appearance of appearances) {
    const resolved = resolveQuestionPaperPdfUrl(appearance.question_paper);
    if (resolved) return resolved;
  }

  return null;
}

function QuestionProse({ text, size, className = "", textClassName }) {
  const prose = proseWithoutTables(text);
  if (!prose) return null;

  const proseClass = textClassName ?? TEXT_SIZE[size];

  return (
    <QuestionMathText
      as="p"
      text={prose}
      className={`${proseClass} ${className}`.trim()}
    />
  );
}

export default function QuestionText({
  text,
  content,
  size = "sm",
  marks,
  pdfUrl,
  questionId,
  subjectId,
  showFigures = true,
  className = "",
}) {
  const { subject } = useSelectedSubject();
  const resolvedSubjectId = subjectId ?? subject?.id;
  const { hasAccess, isPaidSubject } = useSubjectAccess(resolvedSubjectId);
  const allowPdfAccess = !isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const figureContent = content ?? text;
  const needsPdfLookup =
    allowPdfAccess && showFigures && !pdfUrl && questionId && questionNeedsPdfUrl(figureContent);

  const { data: appearances = [] } = useGetQuestionAppearancesQuery(
    { questionId },
    { skip: !needsPdfLookup },
  );

  const resolvedPdfUrl = allowPdfAccess ? resolveReferencePdfUrl(pdfUrl, appearances) : null;
  const structured = parseQuestionContent(content) ?? parseQuestionContent(text);

  if (!structured) {
    const { text: prose, tables } = splitTextAndTables(text ?? "");

    return (
      <div className={className}>
        {prose && (
          <QuestionMathText as="p" text={prose} className={TEXT_SIZE[size]} />
        )}
        <QuestionMediaRow
          tables={tables}
          content={figureContent}
          pdfUrl={resolvedPdfUrl}
          size={size}
          showFigures={showFigures}
        />
      </div>
    );
  }

  const tables = collectQuestionTables(structured);
  const subParts = (structured.sub_parts ?? []).map((part, index) => ({
    ...part,
    key: part.label ?? index,
    prose: proseWithoutTables(part.text),
  }));
  const hasPerPartMarks = subParts.some((part) => part.marks != null);

  return (
    <div className={`space-y-1.5 ${className}`}>
      <QuestionProse text={structured.stem} size={size} />
      <QuestionProse text={structured.context} size={size} />

      {structured.instruction && (
        <QuestionMathText as="p" text={structured.instruction} className={TEXT_SIZE[size]} />
      )}

      {subParts.length > 0 && (
        <ol className="space-y-2">
          {subParts.map((part) => (
            <li key={part.key} className="space-y-1">
              <div className="flex gap-1.5">
                <span className={`${LABEL_WIDTH[size]} shrink-0 ${LABEL_SIZE[size]}`}>
                  {part.label ? `${part.label})` : `${part.key + 1}.`}
                </span>
                <div className="min-w-0 flex-1">
                  {part.prose && (
                    <span className={NORMAL_TEXT_SIZE[size]}>
                      <QuestionMathText text={part.prose} />
                      {part.marks != null && (
                        <span className={`ml-1.5 whitespace-nowrap ${MARKS_SIZE[size]}`}>
                          ({part.marks} Marks)
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {marks != null && !hasPerPartMarks && (subParts.length > 0 || structured.instruction || structured.context) && (
        <p className={`text-right ${MARKS_SIZE[size]}`}>({marks} Marks)</p>
      )}

      <QuestionMediaRow
        tables={tables}
        content={figureContent}
        pdfUrl={resolvedPdfUrl}
        size={size}
        showFigures={showFigures}
      />
    </div>
  );
}
