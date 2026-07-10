#!/usr/bin/env node
/**
 * Student testing guide PDF — branded layout.
 * Run: node scripts/generate-student-guide-pdf.mjs
 */
import { jsPDF } from "jspdf";
import { readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const mdPath = join(root, "docs", "student-testing-guide.md");
const outPath = join(root, "docs", "student-testing-guide.pdf");

const W = 210;
const H = 297;
const M = 16;
const CW = W - M * 2;
const FOOTER_Y = H - 10;

const C = {
  brand: [37, 99, 235],
  brandDark: [30, 64, 175],
  brandLight: [219, 234, 254],
  ink: [15, 23, 42],
  body: [51, 65, 85],
  muted: [100, 116, 139],
  white: [255, 255, 255],
  border: [226, 232, 240],
  tableHead: [241, 245, 249],
  callout: [239, 246, 255],
  calloutBorder: [191, 219, 254],
};

let pageNum = 1;

function sanitizeText(text) {
  return text
    .replace(/→/g, " > ")
    .replace(/—/g, "-")
    .replace(/–/g, "-")
    .replace(/·/g, " - ")
    .replace(/['']/g, "'")
    .replace(/[""]/g, '"')
    .replace(/…/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripMd(text) {
  return sanitizeText(
    text
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^[>]\s?/gm, ""),
  );
}

function wrap(doc, text, width, size = 10) {
  doc.setFontSize(size);
  return doc.splitTextToSize(stripMd(text), width);
}

function setRgb(doc, [r, g, b]) {
  doc.setTextColor(r, g, b);
  doc.setDrawColor(r, g, b);
  doc.setFillColor(r, g, b);
}

function addFooter(doc) {
  setRgb(doc, C.muted);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text("Smart Score - Student Guide", M, FOOTER_Y);
  doc.text(String(pageNum), W - M, FOOTER_Y, { align: "right" });
  pageNum += 1;
}

function newPage(doc) {
  addFooter(doc);
  doc.addPage();
  drawPageChrome(doc);
  return M + 6;
}

function drawPageChrome(doc) {
  setRgb(doc, C.brandLight);
  doc.rect(0, 0, W, 8, "F");
  setRgb(doc, C.brand);
  doc.rect(0, 8, W, 1.2, "F");
}

function ensure(doc, y, need) {
  if (y + need > FOOTER_Y - 6) return newPage(doc);
  return y;
}

function parseBlocks(markdown) {
  const lines = markdown.split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("# ")) {
      blocks.push({ type: "title", text: line.slice(2).trim() });
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push({ type: "h2", text: line.slice(3).trim() });
      i++;
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push({ type: "h3", text: line.slice(4).trim() });
      i++;
      continue;
    }
    if (line.startsWith("> ")) {
      const quote = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quote.push(lines[i].slice(2).trim());
        i++;
      }
      blocks.push({ type: "callout", text: quote.join(" ") });
      continue;
    }
    if (line.startsWith("---")) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }
    if (line.startsWith("|")) {
      const tableLines = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        tableLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: "table", lines: tableLines });
      continue;
    }
    if (line.startsWith("- ")) {
      const items = [];
      while (i < lines.length && lines[i].startsWith("- ")) {
        items.push(lines[i].slice(2).trim());
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }
    if (/^\d+\.\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s*/, "").trim());
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }
    if (!line.trim()) {
      blocks.push({ type: "space", size: 2.5 });
      i++;
      continue;
    }

    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("#") &&
      !lines[i].startsWith("|") &&
      !lines[i].startsWith("- ") &&
      !/^\d+\.\s/.test(lines[i]) &&
      !lines[i].startsWith("---") &&
      !lines[i].startsWith("> ")
    ) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "p", text: para.join(" ") });
  }
  return blocks;
}

function drawCover(doc, title, subtitle) {
  // White cover — accent bar only (no full-page background fill).
  drawPageChrome(doc);

  setRgb(doc, C.brandDark);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("STUDENT GUIDE", M, 36);

  setRgb(doc, C.ink);
  doc.setFontSize(28);
  const titleLines = wrap(doc, title.replace(/ - .*/, "").replace(/ — .*/, ""), CW, 28);
  doc.text(titleLines, M, 54);

  setRgb(doc, C.body);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11.5);
  const subLines = wrap(doc, subtitle, CW, 11.5);
  const subY = 54 + titleLines.length * 12 + 6;
  doc.text(subLines, M, subY);

  setRgb(doc, C.muted);
  doc.setFontSize(9.5);
  const taglineY = subY + subLines.length * 5.5 + 10;
  const tagline = wrap(doc, "Past papers - Topic insights - Syllabus search - Model papers", CW, 9.5);
  doc.text(tagline, M, taglineY);

  const features = [
    ["Top Questions", "Most repeated exam questions"],
    ["Key Topics", "Where marks cluster"],
    ["Units & Modules", "Paste syllabus units, get matching questions"],
    ["Model Papers", "AI practice from real papers"],
  ];

  let fy = taglineY + tagline.length * 4.5 + 10;
  const cardW = CW / 2 - 2;
  features.forEach(([head, detail], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = M + col * (CW / 2 + 2);
    const detailLines = wrap(doc, detail, cardW - 10, 8);
    const cardH = 10 + detailLines.length * 4;
    const y = fy + row * (cardH + 6);

    setRgb(doc, C.border);
    doc.roundedRect(x, y, cardW, cardH, 2, 2, "S");
    setRgb(doc, C.brandDark);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(head, x + 5, y + 7);
    setRgb(doc, C.body);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(detailLines, x + 5, y + 12);
  });

  setRgb(doc, C.muted);
  doc.setFontSize(9);
  doc.text("July 2026 - For VTU testers and students", M, H - 24);
  addFooter(doc);
  doc.addPage();
  drawPageChrome(doc);
}

function drawCallout(doc, text, y) {
  const lines = wrap(doc, text, CW - 14, 9.5);
  const h = lines.length * 4.8 + 10;
  y = ensure(doc, y, h + 4);

  setRgb(doc, C.calloutBorder);
  doc.roundedRect(M, y - 4, CW, h, 2, 2, "S");
  setRgb(doc, C.callout);
  doc.roundedRect(M + 0.4, y - 3.6, CW - 0.8, h - 0.8, 2, 2, "F");

  setRgb(doc, C.brandDark);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(lines, M + 7, y + 2);

  return y + h + 4;
}

function drawH2(doc, text, y) {
  y = ensure(doc, y, 14);
  y += 5;
  setRgb(doc, C.brand);
  doc.rect(M, y - 5, 3, 8, "F");
  setRgb(doc, C.ink);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(text, M + 6, y);
  return y + 8;
}

function drawH3(doc, text, y) {
  y = ensure(doc, y, 12);
  setRgb(doc, C.brandDark);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  const lines = wrap(doc, text, CW, 11);
  doc.text(lines, M, y);
  return y + lines.length * 5.5 + 2;
}

function drawP(doc, text, y, opts = {}) {
  const isWhere = text.startsWith("**Where:**");
  const isWhy = text.startsWith("**Why it helps:**");
  const isTip = text.startsWith("**Tip:**");

  if (isWhere || isWhy || isTip) {
    const label = isWhere ? "Where:" : isWhy ? "Why it helps:" : "Tip:";
    const body = stripMd(text.replace(/^\*\*[^*]+\*\*\s*/, ""));
    y = ensure(doc, y, 10);
    setRgb(doc, C.brandDark);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(label, M, y);
    y += 5;
    setRgb(doc, C.body);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const bodyLines = wrap(doc, body, CW, 10);
    y = ensure(doc, y, bodyLines.length * 5);
    doc.text(bodyLines, M, y);
    return y + bodyLines.length * 5 + 2;
  }

  setRgb(doc, opts.muted ? C.muted : C.body);
  doc.setFont("helvetica", opts.italic ? "italic" : "normal");
  doc.setFontSize(opts.size ?? 10);
  const lines = wrap(doc, text, CW, opts.size ?? 10);
  const h = lines.length * (opts.lineHeight ?? 5);
  y = ensure(doc, y, h);
  doc.text(lines, M, y);
  return y + h + (opts.gap ?? 2);
}

function drawList(doc, items, y, ordered = false) {
  setRgb(doc, C.body);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  items.forEach((item, idx) => {
    const prefix = ordered ? `${idx + 1}. ` : "- ";
    const lines = wrap(doc, prefix + item, CW - 6, 10);
    const h = lines.length * 5;
    y = ensure(doc, y, h);
    doc.text(lines, M + 3, y);
    y += h + 1.5;
  });
  return y + 1;
}

function drawTable(doc, tableLines, y) {
  const rows = tableLines
    .filter((l) => !/^\|\s*-+/.test(l))
    .map((l) => l.split("|").slice(1, -1).map((c) => stripMd(c.trim())));

  if (!rows.length) return y;

  const cols = rows[0].length;
  const colWidths =
    cols === 2
      ? [CW * 0.34, CW * 0.66]
      : cols === 3
        ? [CW * 0.08, CW * 0.42, CW * 0.5]
        : Array.from({ length: cols }, () => CW / cols);

  rows.forEach((row, ri) => {
    const wrapped = row.map((cell, ci) => wrap(doc, cell, colWidths[ci] - 6, 8.5));
    const rowH = Math.max(...wrapped.map((l) => l.length)) * 4.6 + 6;
    y = ensure(doc, y, rowH + 2);

    if (ri === 0) {
      setRgb(doc, C.tableHead);
      doc.roundedRect(M, y - 4, CW, rowH, 1.5, 1.5, "F");
    } else if (ri % 2 === 0) {
      setRgb(doc, [248, 250, 252]);
      doc.rect(M, y - 4, CW, rowH, "F");
    }

    let x = M;
    row.forEach((_, ci) => {
      setRgb(doc, ri === 0 ? C.brandDark : C.body);
      doc.setFont("helvetica", ri === 0 ? "bold" : "normal");
      doc.setFontSize(8.5);
      doc.text(wrapped[ci], x + 4, y + 1);
      x += colWidths[ci];
    });

    y += rowH;
    if (ri === 0) {
      setRgb(doc, C.border);
      doc.line(M, y - 1, M + CW, y - 1);
    }
  });

  return y + 5;
}

function generate() {
  pageNum = 1;
  const blocks = parseBlocks(readFileSync(mdPath, "utf8"));
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  const titleBlock = blocks.find((b) => b.type === "title");
  const introBlock = blocks.find((b) => b.type === "p");

  drawCover(
    doc,
    titleBlock?.text ?? "Smart Score",
    introBlock?.text ?? "Exam prep from real past papers.",
  );

  let y = M + 6;
  let skippedIntro = 0;

  blocks.forEach((block) => {
    if (block.type === "title") return;
    if (block.type === "p" && skippedIntro === 0) {
      skippedIntro = 1;
      return;
    }

    switch (block.type) {
      case "callout":
        y = drawCallout(doc, block.text, y);
        break;
      case "h2":
        y = drawH2(doc, block.text, y);
        break;
      case "h3":
        y = drawH3(doc, block.text, y);
        break;
      case "p":
        y = drawP(doc, block.text, y, {
          italic: block.text.startsWith("*") && block.text.endsWith("*"),
          muted: block.text.startsWith("*Smart Score"),
          size: block.text.startsWith("*") ? 9 : 10,
        });
        break;
      case "ul":
        y = drawList(doc, block.items, y, false);
        break;
      case "ol":
        y = drawList(doc, block.items, y, true);
        break;
      case "table":
        y = drawTable(doc, block.lines, y);
        break;
      case "hr":
        y = ensure(doc, y, 8);
        setRgb(doc, C.border);
        doc.line(M, y, M + CW, y);
        y += 8;
        break;
      case "space":
        y += block.size;
        break;
      default:
        break;
    }
  });

  addFooter(doc);
  writeFileSync(outPath, Buffer.from(doc.output("arraybuffer")));
  console.log(`Wrote ${outPath}`);
}

generate();
