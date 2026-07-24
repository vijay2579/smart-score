import { jsPDF } from "jspdf";
import { formatCgpa, formatGradePoints, gradePointsFor } from "./vtuResults";

const NAVY = [30, 58, 95];
const INK = [26, 47, 74];
const MUTED = [100, 116, 139];
const LINE = [148, 163, 184];
const ROW_ALT = [248, 250, 252];
const PASS = [4, 120, 87];
const FAIL = [185, 28, 28];

function drawCentered(doc, text, y, fontSize, style = "normal", color = INK) {
  doc.setFont("times", style);
  doc.setFontSize(fontSize);
  doc.setTextColor(...color);
  const pageW = doc.internal.pageSize.getWidth();
  doc.text(String(text ?? ""), pageW / 2, y, { align: "center" });
}

function ensureSpace(doc, y, need, margin) {
  const pageH = doc.internal.pageSize.getHeight();
  if (y + need <= pageH - margin) return y;
  doc.addPage();
  return margin;
}

function drawCell(doc, x, y, w, h, label, value, { mono = false, valueBold = true } = {}) {
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.4);
  doc.rect(x, y, w, h);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6);
  doc.setTextColor(...MUTED);
  doc.text(String(label).toUpperCase(), x + 4, y + 9);

  doc.setFont(mono ? "courier" : "times", valueBold ? "bold" : "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...INK);
  const lines = doc.splitTextToSize(String(value ?? "—"), w - 8);
  doc.text(lines, x + 4, y + 20);
}

/** Student-facing VTU-style marksheet PDF matching the on-screen grade card. */
export function downloadVtuResultPdf(result, activeSemester) {
  if (!result?.profile) return;

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentW = pageW - margin * 2;
  let y = margin + 8;

  const profile = result.profile;
  const semester =
    (result.semesters ?? []).find((row) => Number(row.semester) === Number(activeSemester)) ??
    result.semesters?.[result.semesters.length - 1];
  const subjects = semester?.subjects ?? [];
  const backlog = Number(profile.backlog_count ?? 0);
  const resultStatus = backlog > 0 ? "FAIL" : "PASS";
  const totalCredits =
    semester?.total_credits != null
      ? Number(semester.total_credits)
      : subjects.reduce((sum, row) => sum + (Number(row.credits) || 0), 0);

  const college =
    [profile.college_code, profile.college_name].filter(Boolean).join(" — ") || "—";
  const branch =
    [profile.branch_code, profile.branch_name].filter(Boolean).join(" — ") || "—";

  // Sheet outer border (matches on-screen double frame)
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(1.6);
  doc.rect(margin - 6, margin - 4, contentW + 12, pageH - margin * 2 + 8);
  doc.setLineWidth(0.6);
  doc.rect(margin - 2, margin, contentW + 4, pageH - margin * 2);

  // Compact university header
  drawCentered(doc, "VISVESVARAYA TECHNOLOGICAL UNIVERSITY", y, 11, "bold", INK);
  y += 12;
  drawCentered(doc, "Belagavi, Karnataka", y, 8, "normal", MUTED);
  y += 12;
  drawCentered(doc, "PROVISIONAL GRADE CARD", y, 9.5, "bold", INK);
  y += 11;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text("Generated through Smart Score", pageW / 2, y, { align: "center" });
  y += 10;

  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageW - margin, y);
  y += 10;

  // Particulars: 2 rows × 4 columns (exam session spans 2)
  const cellH = 32;
  const colW = contentW / 4;
  const row1 = [
    { label: "Student Name", value: profile.full_name || "—" },
    { label: "USN", value: profile.usn || "—", mono: true },
    { label: "College", value: college },
    { label: "Branch", value: branch },
  ];
  const row2 = [
    { label: "Scheme", value: profile.scheme_label || "—", w: colW },
    {
      label: "Semester",
      value: semester?.semester != null ? String(semester.semester) : "—",
      w: colW,
    },
    {
      label: "Exam Session",
      value: semester?.exam_session || "—",
      w: colW * 2,
    },
  ];

  let x = margin;
  for (const cell of row1) {
    drawCell(doc, x, y, colW, cellH, cell.label, cell.value, { mono: cell.mono });
    x += colW;
  }
  y += cellH;

  x = margin;
  for (const cell of row2) {
    drawCell(doc, x, y, cell.w, cellH, cell.label, cell.value);
    x += cell.w;
  }
  y += cellH + 10;

  // Subject table caption
  const caption = `Semester ${semester?.semester ?? "—"} · Subject-wise grades`;
  doc.setFillColor(...NAVY);
  doc.rect(margin, y, contentW, 16, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text(caption.toUpperCase(), pageW / 2, y + 11, { align: "center" });
  y += 16;

  const cols = [
    { label: "Sl.", x: margin, w: 28, align: "center" },
    { label: "Subject Code", x: margin + 28, w: 78, align: "left" },
    { label: "Subject Name", x: margin + 106, w: 230, align: "left" },
    { label: "Credits", x: margin + 336, w: 48, align: "center" },
    { label: "Grade", x: margin + 384, w: 42, align: "center" },
    { label: "GP", x: margin + 426, w: contentW - 426, align: "center" },
  ];

  // Table header
  doc.setFillColor(226, 232, 240);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.4);
  doc.rect(margin, y, contentW, 16, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(30, 41, 59);
  for (const col of cols) {
    const tx = col.align === "center" ? col.x + col.w / 2 : col.x + 3;
    doc.text(col.label.toUpperCase(), tx, y + 11, {
      align: col.align === "center" ? "center" : "left",
    });
  }
  y += 16;

  doc.setFontSize(8);
  if (!subjects.length) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...MUTED);
    doc.text("No subjects recorded for this semester.", margin + 4, y + 12);
    y += 22;
  } else {
    subjects.forEach((subject, index) => {
      const nameLines = doc.splitTextToSize(String(subject.subject_name || "—"), cols[2].w - 6);
      const rowH = Math.max(16, nameLines.length * 10 + 6);
      y = ensureSpace(doc, y, rowH + 2, margin);

      if (index % 2 === 0) {
        doc.setFillColor(...ROW_ALT);
        doc.rect(margin, y, contentW, rowH, "F");
      }
      doc.setDrawColor(...LINE);
      doc.rect(margin, y, contentW, rowH);

      const gp = gradePointsFor(subject.grade, subject.grade_points);
      const values = [
        String(index + 1),
        String(subject.subject_code || "—"),
        nameLines,
        String(subject.credits ?? "—"),
        String(subject.grade || "—"),
        formatGradePoints(gp),
      ];

      cols.forEach((col, i) => {
        const isGrade = i === 4;
        doc.setFont(i === 1 ? "courier" : "helvetica", isGrade || i === 0 ? "bold" : "normal");
        doc.setTextColor(...INK);
        const tx = col.align === "center" ? col.x + col.w / 2 : col.x + 3;
        const ty = y + (Array.isArray(values[i]) ? 10 : rowH / 2 + 3);
        doc.text(values[i], tx, ty, {
          align: col.align === "center" ? "center" : "left",
        });
      });

      y += rowH;
    });
  }

  y += 8;
  y = ensureSpace(doc, y, 42, margin);

  // Compact summary row (4 columns) — matches on-screen summary
  const summaryH = 34;
  const sumW = contentW / 4;
  const summary = [
    {
      label: "Total Credits",
      value: Number.isFinite(totalCredits) ? String(totalCredits) : "—",
      color: INK,
    },
    { label: "SGPA", value: formatCgpa(semester?.sgpa), color: INK },
    { label: "CGPA", value: formatCgpa(profile.cgpa), color: INK },
    {
      label: "Result",
      value: `${resultStatus} · ${backlog} backlog${backlog === 1 ? "" : "s"}`,
      color: backlog > 0 ? FAIL : PASS,
    },
  ];

  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.8);
  doc.rect(margin, y, contentW, summaryH);

  summary.forEach((item, index) => {
    const sx = margin + sumW * index;
    if (index > 0) {
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.4);
      doc.line(sx, y, sx, y + summaryH);
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(...MUTED);
    doc.text(item.label.toUpperCase(), sx + 5, y + 11);
    doc.setFont("times", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...item.color);
    doc.text(String(item.value), sx + 5, y + 24);
  });

  y += summaryH + 14;
  y = ensureSpace(doc, y, 28, margin);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  const disclaimer = doc.splitTextToSize(
    "Generated through Smart Score from saved or fetched marksheet data. This is not an official VTU portal document.",
    contentW,
  );
  doc.text(disclaimer, margin, y);

  const stamp = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  doc.setFontSize(6.5);
  doc.text(`Generated: ${stamp}`, margin, pageH - 18);

  doc.save(`${profile.usn || "result"}-vtu-marksheet.pdf`);
}
