import {
  Alignment,
  Autoformat,
  AutoLink,
  BlockQuote,
  Bold,
  Code,
  CodeBlock,
  DecoupledEditor,
  Emoji,
  Essentials,
  FindAndReplace,
  FontBackgroundColor,
  FontColor,
  FontFamily,
  FontSize,
  Fullscreen,
  GeneralHtmlSupport,
  Heading,
  Highlight,
  HorizontalLine,
  Image,
  ImageCaption,
  ImageInsert,
  ImageResize,
  ImageStyle,
  ImageToolbar,
  ImageUpload,
  Indent,
  IndentBlock,
  Italic,
  Link,
  List,
  MediaEmbed,
  Mention,
  PageBreak,
  Paragraph,
  PasteFromOffice,
  RemoveFormat,
  SelectAll,
  SourceEditing,
  SpecialCharacters,
  SpecialCharactersArrows,
  SpecialCharactersCurrency,
  SpecialCharactersEssentials,
  SpecialCharactersLatin,
  SpecialCharactersMathematical,
  SpecialCharactersText,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  TableCellProperties,
  TableProperties,
  TableToolbar,
  TodoList,
  Underline,
  Undo,
  WordCount,
} from "ckeditor5";

import { createLecturerImageUploadAdapterPlugin } from "./ckeditorUploadAdapter";

const BASE_PLUGINS = [
  Essentials,
  Paragraph,
  Heading,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Subscript,
  Superscript,
  FontFamily,
  FontSize,
  FontColor,
  FontBackgroundColor,
  Alignment,
  Indent,
  IndentBlock,
  List,
  TodoList,
  Link,
  AutoLink,
  Image,
  ImageCaption,
  ImageInsert,
  ImageResize,
  ImageStyle,
  ImageToolbar,
  ImageUpload,
  Table,
  TableToolbar,
  TableProperties,
  TableCellProperties,
  BlockQuote,
  Code,
  CodeBlock,
  HorizontalLine,
  SpecialCharacters,
  SpecialCharactersEssentials,
  SpecialCharactersArrows,
  SpecialCharactersCurrency,
  SpecialCharactersLatin,
  SpecialCharactersMathematical,
  SpecialCharactersText,
  MediaEmbed,
  RemoveFormat,
  FindAndReplace,
  SourceEditing,
  GeneralHtmlSupport,
  WordCount,
  PasteFromOffice,
  Autoformat,
  Highlight,
  PageBreak,
  SelectAll,
  Fullscreen,
  Mention,
  Emoji,
  Undo,
];

const BASE_TOOLBAR = [
  "undo",
  "redo",
  "|",
  "heading",
  "fontFamily",
  "fontSize",
  "|",
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "subscript",
  "superscript",
  "|",
  "fontColor",
  "fontBackgroundColor",
  "highlight",
  "|",
  "alignment",
  "|",
  "bulletedList",
  "numberedList",
  "todoList",
  "outdent",
  "indent",
  "|",
  "blockQuote",
  "emoji",
  "|",
  "link",
  "insertTable",
  "mediaEmbed",
  "specialCharacters",
  "horizontalLine",
  "pageBreak",
  "|",
  "code",
  "codeBlock",
  "removeFormat",
  "|",
  "findAndReplace",
  "selectAll",
  "sourceEditing",
  "fullscreen",
];

function blockNameFromEditor(editor) {
  const position = editor.model.document.selection.getFirstPosition();
  if (!position) return "p";

  let node = position.parent;
  while (node && !editor.model.schema.isBlock(node)) {
    node = node.parent;
  }

  if (!node) return "p";
  if (node.name === "paragraph") return "p";
  if (node.name.startsWith("heading")) return node.name.replace("heading", "h");
  if (node.name === "blockQuote") return "blockquote";
  if (node.name === "listItem") return "li";
  if (node.name === "table") return "table";
  if (node.name === "codeBlock") return "pre";
  return node.name;
}

export { DecoupledEditor, blockNameFromEditor };

export function createRichTextEditorConfig({
  placeholder = "Write your answer…",
  enableImages = false,
  canUploadImages = false,
  userId,
  onImageError,
  onWordCountUpdate,
}) {
  const plugins = [...BASE_PLUGINS];
  const toolbarItems = [...BASE_TOOLBAR];

  if (enableImages) {
    const imageIndex = toolbarItems.indexOf("mediaEmbed");
    toolbarItems.splice(imageIndex, 0, "uploadImage");
    if (canUploadImages && userId) {
      plugins.push(createLecturerImageUploadAdapterPlugin(userId, onImageError));
    }
  }

  return {
    licenseKey: "GPL",
    plugins,
    toolbar: {
      items: toolbarItems,
      shouldNotGroupWhenFull: true,
    },
    placeholder,
    link: {
      addTargetToExternalLinks: true,
      defaultProtocol: "https://",
    },
    image: {
      toolbar: [
        "imageTextAlternative",
        "|",
        "imageStyle:inline",
        "imageStyle:block",
        "imageStyle:side",
        "|",
        "resizeImage",
      ],
      insert: {
        integrations: canUploadImages ? ["upload", "url"] : ["url"],
      },
      upload: {
        types: ["jpeg", "png", "webp", "gif"],
      },
    },
    table: {
      contentToolbar: ["tableColumn", "tableRow", "mergeTableCells", "tableProperties", "tableCellProperties"],
    },
    fontFamily: {
      supportAllValues: true,
    },
    fontSize: {
      options: [10, 12, 14, "default", 18, 20, 24, 28, 32],
      supportAllValues: true,
    },
    heading: {
      options: [
        { model: "paragraph", title: "Paragraph", class: "ck-heading_paragraph" },
        { model: "heading1", view: "h1", title: "Heading 1", class: "ck-heading_heading1" },
        { model: "heading2", view: "h2", title: "Heading 2", class: "ck-heading_heading2" },
        { model: "heading3", view: "h3", title: "Heading 3", class: "ck-heading_heading3" },
        { model: "heading4", view: "h4", title: "Heading 4", class: "ck-heading_heading4" },
      ],
    },
    htmlSupport: {
      allow: [
        {
          name: "img",
          attributes: {
            class: true,
            alt: true,
            src: true,
          },
        },
      ],
    },
    wordCount: {
      onUpdate: (stats) => {
        onWordCountUpdate?.(stats);
      },
    },
  };
}
