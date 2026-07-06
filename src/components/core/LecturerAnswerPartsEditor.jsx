import { forwardRef, useImperativeHandle, useRef } from "react";
import RichTextEditor from "./RichTextEditor";
import { emptyAnswerPart } from "../../lib/lecturer/answerParts";
import "../../styles/component/LecturerAnswerPartsEditor.scss";

function normalizeToSinglePart(parts) {
  const safeParts = parts?.length ? parts : [emptyAnswerPart()];
  if (safeParts.length === 1) {
    return safeParts[0];
  }

  const answer = safeParts
    .map((part) => part.answer)
    .filter(Boolean)
    .join("");

  return { label: "", marks: "", answer };
}

const LecturerAnswerPartsEditor = forwardRef(function LecturerAnswerPartsEditor(
  {
    parts,
    onChange,
    disabled = false,
    onImageError,
    editorVariant = "compact",
    editorMinHeight = 220,
  },
  ref,
) {
  const editorRef = useRef(null);
  const part = normalizeToSinglePart(parts);

  useImperativeHandle(
    ref,
    () => ({
      getParts() {
        const html = editorRef.current?.getData() ?? part.answer ?? "";
        return [{ label: "", marks: "", answer: html }];
      },
    }),
    [part.answer],
  );

  function updateAnswer(html) {
    onChange([{ label: "", marks: "", answer: html }]);
  }

  return (
    <div className="lecturer-parts-editor">
      <RichTextEditor
        ref={editorRef}
        value={part.answer}
        onChange={updateAnswer}
        placeholder="Write your answer…"
        disabled={disabled}
        enableImages
        onImageError={onImageError}
        variant={editorVariant}
        minHeight={editorMinHeight}
        aria-label="Answer"
      />
    </div>
  );
});

export default LecturerAnswerPartsEditor;
