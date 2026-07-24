import { jsPDF } from "jspdf";
import { formatCgpa, formatGradePoints, gradePointsFor } from "./vtuResults";

function drawCentered(doc, text, y, fontSize, style = "normal") {
  doc.setFont("helvetica", style);
  doc.setFontSize(fontSize);
  const pageW = doc.internal.pageSize.getWidth();
  doc.text(String(text ?? ""), pageW / 2, y, { align: "center" });
}

function drawHLine(doc, x1, x2, y) {
  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.6);
  doc.line(x1, y, x2, y);
}

function ensureSpace(doc, y, need, margin) {
  if (y + need <= doc.internal.pageSize.getHeight() - margin) return y;
  doc.addPage();
  return margin;
}

/** Student-facing VTU-style marksheet PDF for a cached USN result. */
export function downloadVtuResultPdf(result, activeSemester) {
  if (!result?.profile) return;

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;
  const contentW = pageW - margin * 2;
  let y = margin;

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

  // Outer border
  doc.setDrawColor(15, 39, 79);
  doc.setLineWidth(1.4);
  doc.rect(margin - 8, margin - 12, contentW + 16, doc.internal.pageSize.getHeight() - margin * 2 + 24);

  drawCentered(doc, "VISVESVARAYA TECHNOLOGICAL UNIVERSITY", y, 13, "bold");
  y += 16;
  drawCentered(doc, "Belagavi, Karnataka", y, 9, "normal");
  y += 18;
  drawCentered(doc, "PROVISIONAL GRADE CARD", y, 12, "bold");
  y += 14;
  doc.setTextColor(100);
  drawCentered(doc, "Generated through Smart Score", y, 8, "normal");
  doc.setTextColor(0);
  y += 18;
  drawHLine(doc, margin, pageW - margin, y);
  y += 18;

  const particulars = [
    ["Student Name", profile.full_name || "—"],
    ["University Seat Number (USN)", profile.usn || "—"],
    ["College", [profile.college_code, profile.college_name].filter(Boolean).join(" — ") || "—"],
    [
      "Branch / Programme",
      [profile.branch_code, profile.branch_name].filter(Boolean).join(" — ") || "—",
    ],
    ["Scheme", profile.scheme_label || "—"],
    ["Semester", semester?.semester != null ? String(semester.semester) : "—"],
    ["Exam Session", semester?.exam_session || "—"],
  ];

  doc.setFontSize(9);
  for (const [label, value] of particulars) {
    y = ensureSpace(doc, y, 16, margin);
    doc.setFont("helvetica", "bold");
    doc.text(label, margin, y);
    doc.setFont("helvetica", "normal");
    const wrapped = doc.splitTextToSize(String(value), contentW - 160);
    doc.text(wrapped, margin + 160, y);
    y += Math.max(14, wrapped.length * 12);
  }

  y += 8;
  drawHLine(doc, margin, pageW - margin, y);
  y += 16;

  // Subject table header
  const cols = [
    { key: "sl", label: "Sl.", x: margin, w: 28 },
    { key: "code", label: "Subject Code", x: margin + 28, w: 78 },
    { key: "name", label: "Subject Name", x: margin + 106, w: 230 },
    { key: "cr", label: "Credits", x: margin + 336, w: 48 },
    { key: "grade", label: "Grade", x: margin + 384, w: 42 },
    { key: "gp", label: "GP", x: margin + 426, w: 40 },
  ];

  y = ensureSpace(doc, y, 28, margin);
  doc.setFillColor(15, 39, 79);
  doc.rect(margin, y - 11, contentW, 18, "F");
  doc.setTextColor(255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  for (const col of cols) {
    doc.text(col.label, col.x + 2, y);
  }
  doc.setTextColor(0);
  y += 16;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);

  if (!subjects.length) {
    doc.text("No subjects recorded for this semester.", margin, y);
    y += 16;
  } else {
    subjects.forEach((subject, index) => {
      const nameLines = doc.splitTextToSize(String(subject.subject_name || "—"), cols[2].w - 4);
      const rowH = Math.max(14, nameLines.length * 11);
      y = ensureSpace(doc, y, rowH + 6, margin);

      if (index % 2 === 0) {
        doc.setFillColor(241, 245, 249);
        doc.rect(margin, y - 10, contentW, rowH + 4, "F");
      }

      const gp = gradePointsFor(subject.grade, subject.grade_points);
      doc.text(String(index + 1), cols[0].x + 2, y);
      doc.text(String(subject.subject_code || "—"), cols[1].x + 2, y);
      doc.text(nameLines, cols[2].x + 2, y);
      doc.text(String(subject.credits ?? "—"), cols[3].x + 2, y);
      doc.setFont("helvetica", "bold");
      doc.text(String(subject.grade || "—"), cols[4].x + 2, y);
      doc.setFont("helvetica", "normal");
      doc.text(formatGradePoints(gp), cols[5].x + 2, y);
      y += rowH + 2;
    });
  }

  y += 10;
  drawHLine(doc, margin, pageW - margin, y);
  y += 18;

  y = ensureSpace(doc, y, 70, margin);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("RESULT SUMMARY", margin, y);
  y += 16;

  doc.setFontSize(9);
  const summary = [
    ["Total Credits", Number.isFinite(totalCredits) ? String(totalCredits) : "—"],
    ["Semester Grade Point Average (SGPA)", formatCgpa(semester?.sgpa)],
    ["Cumulative Grade Point Average (CGPA)", formatCgpa(profile.cgpa)],
    ["Result", `${resultStatus} · ${backlog} backlog${backlog === 1 ? "" : "s"}`],
  ];

  for (const [label, value] of summary) {
    doc.setFont("helvetica", "normal");
    doc.text(label, margin, y);
    doc.setFont("helvetica", "bold");
    doc.text(String(value), margin + 260, y);
    y += 14;
  }

  y += 18;
  y = ensureSpace(doc, y, 40, margin);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(90);
  const disclaimer = doc.splitTextToSize(
    "Generated through Smart Score from saved / fetched marksheet data. This is not an official VTU certificate.",
    contentW,
  );
  doc.text(disclaimer, margin, y);
  doc.setTextColor(0);

  const stamp = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  doc.setFontSize(7);
  doc.text(`Generated: ${stamp}`, margin, doc.internal.pageSize.getHeight() - 22);

  doc.save(`${profile.usn || "result"}-vtu-marksheet.pdf`);
}
