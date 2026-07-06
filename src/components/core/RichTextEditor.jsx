import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from "react";
import { CKEditor } from "@ckeditor/ckeditor5-react";
import { useAuth } from "../../context/AuthContext";
import { isActiveLecturer } from "../../lib/lecturerAccount";
import {
  DecoupledEditor,
  blockNameFromEditor,
  createRichTextEditorConfig,
} from "../../lib/richText/ckeditorConfig";
import "ckeditor5/ckeditor5.css";
import "../../styles/core/RichTextEditor.scss";

export default forwardRef(function RichTextEditor({
  value = "",
  onChange,
  placeholder = "Write your answer…",
  disabled = false,
  enableImages = false,
  onImageError,
  id,
  minHeight = 280,
  variant = "document",
  "aria-label": ariaLabel = "Answer editor",
}, ref) {
  const { profile, lecturer } = useAuth();
  const toolbarRef = useRef(null);
  const editorRef = useRef(null);
  const lastEmittedRef = useRef(value);
  const [mounted, setMounted] = useState(false);
  const [blockName, setBlockName] = useState("p");
  const [wordStats, setWordStats] = useState({ words: 0, characters: 0 });

  const canUploadImages = enableImages && isActiveLecturer(lecturer) && Boolean(profile?.id);

  useImperativeHandle(
    ref,
    () => ({
      getData() {
        const editor = editorRef.current;
        if (editor) {
          const html = editor.getData();
          lastEmittedRef.current = html;
          return html;
        }
        return lastEmittedRef.current ?? value ?? "";
      },
    }),
    [value],
  );

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  const handleWordCountUpdate = useCallback((stats) => {
    setWordStats(stats);
  }, []);

  const editorConfig = useMemo(
    () =>
      createRichTextEditorConfig({
        placeholder,
        enableImages,
        canUploadImages,
        userId: profile?.id,
        onImageError,
        onWordCountUpdate: handleWordCountUpdate,
      }),
    [placeholder, enableImages, canUploadImages, profile?.id, onImageError, handleWordCountUpdate],
  );

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    if (disabled) {
      editor.enableReadOnlyMode("rich-text-disabled");
    } else {
      editor.disableReadOnlyMode("rich-text-disabled");
    }
  }, [disabled]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (value === lastEmittedRef.current) return;
    if (value === editor.getData()) return;

    editor.setData(value || "");
    lastEmittedRef.current = value;
  }, [value]);

  function handleReady(editor) {
    editorRef.current = editor;

    if (toolbarRef.current) {
      toolbarRef.current.appendChild(editor.ui.view.toolbar.element);
    }

    const editable = editor.ui.view.editable.element;
    if (editable) {
      editable.setAttribute("aria-label", ariaLabel);
      editable.style.minHeight = `${minHeight}px`;
      if (id) {
        editable.id = id;
      }
    }

    const updateBlockName = () => {
      setBlockName(blockNameFromEditor(editor));
    };

    editor.model.document.selection.on("change", updateBlockName);
    updateBlockName();

    if (disabled) {
      editor.enableReadOnlyMode("rich-text-disabled");
    }

    if (value && value !== editor.getData()) {
      editor.setData(value);
      lastEmittedRef.current = value;
    }
  }

  function handleChange(_event, editor) {
    const html = editor.getData();
    lastEmittedRef.current = html;
    onChange?.(html);
  }

  function handleDestroy() {
    if (toolbarRef.current) {
      Array.from(toolbarRef.current.children).forEach((child) => child.remove());
    }
    editorRef.current = null;
  }

  const rootClass = [
    "rich-text-editor",
    `rich-text-editor--${variant}`,
    disabled ? "rich-text-editor--disabled" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClass}>
      <div className="rich-text-editor__toolbar-host" ref={toolbarRef} role="toolbar" aria-label="Formatting" />
      <div className="rich-text-editor__canvas">
        {mounted ? (
          <CKEditor
            editor={DecoupledEditor}
            config={editorConfig}
            data={value || ""}
            disabled={disabled}
            onReady={handleReady}
            onAfterDestroy={handleDestroy}
            onChange={handleChange}
          />
        ) : null}
      </div>
      <div className="rich-text-editor__status" aria-live="polite">
        <span className="rich-text-editor__path">
          <span className="rich-text-editor__path-tag">&lt;{blockName}&gt;</span>
        </span>
        <span className="rich-text-editor__count">
          words: {wordStats.words} | characters: {wordStats.characters}
        </span>
      </div>
      {enableImages && canUploadImages ? (
        <p className="rich-text-editor__hint">Place the cursor where you want an image, then use Upload image (max 1 MB).</p>
      ) : null}
      {enableImages && !canUploadImages ? (
        <p className="rich-text-editor__hint">Verified active lecturer account required to upload images.</p>
      ) : null}
    </div>
  );
});
