import DOMPurify from "dompurify";
import { LECTURER_ANSWER_IMAGE_BUCKET } from "../lib/lecturer/uploadAnswerImage";

const ANSWER_HTML_CONFIG = {
  ALLOWED_TAGS: [
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "strike",
    "del",
    "ul",
    "ol",
    "li",
    "sub",
    "sup",
    "span",
    "div",
    "img",
    "h1",
    "h2",
    "h3",
    "h4",
    "figure",
    "figcaption",
    "mark",
    "blockquote",
    "pre",
    "code",
    "a",
    "hr",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
  ],
  ALLOWED_ATTR: ["src", "alt", "class", "href", "target", "rel", "style"],
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
};

function isAllowedAnswerImageSrc(src) {
  if (!src || typeof src !== "string") return false;
  try {
    const url = new URL(src, window.location.origin);
    return url.pathname.includes(`/${LECTURER_ANSWER_IMAGE_BUCKET}/`);
  } catch {
    return false;
  }
}

let hooksRegistered = false;

function registerSanitizeHooks() {
  if (hooksRegistered || typeof window === "undefined") return;
  hooksRegistered = true;

  DOMPurify.addHook("uponSanitizeAttribute", (node, data) => {
    if (data.attrName === "src" && node.tagName === "IMG") {
      if (!isAllowedAnswerImageSrc(data.attrValue)) {
        data.keepAttr = false;
      }
      return;
    }

    if (data.attrName === "href" && node.tagName === "A") {
      const href = String(data.attrValue || "");
      if (/^\s*javascript:/i.test(href)) {
        data.keepAttr = false;
      }
    }
  });

  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName !== "A" || !node.hasAttribute("href")) return;
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  });
}

export function sanitizeAnswerHtml(html) {
  if (!html) return "";
  registerSanitizeHooks();
  return DOMPurify.sanitize(String(html), ANSWER_HTML_CONFIG);
}
