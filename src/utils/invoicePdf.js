import { jsPDF } from "jspdf";
import { formatPdfCurrency } from "./currency";
import { formatDate } from "./date";

/** Matches compact invoice view: light blues / soft surfaces, dark ink. */
const C = {
  blue: [37, 99, 235],
  blueSoft: [239, 246, 255],
  blueMid: [219, 234, 254],
  blueBorder: [191, 219, 254],
  violetSoft: [237, 233, 254],
  violet: [91, 33, 182],
  ink: [15, 23, 42],
  muted: [100, 116, 139],
  line: [226, 232, 240],
  soft: [248, 250, 252],
  white: [255, 255, 255],
  paid: [4, 120, 87],
  paidBg: [236, 253, 245],
  paidBorder: [167, 243, 208],
  discount: [5, 150, 105],
  rowAlt: [239, 246, 255],
};

let rupeeGlyphCache = null;

function inrDigits(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "—";
  return Math.abs(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getRupeeGlyphDataUrl() {
  if (rupeeGlyphCache) return rupeeGlyphCache;

  const canvas = document.createElement("canvas");
  const size = 32;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 24px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("₹", 4, size / 2 + 1);
  rupeeGlyphCache = canvas.toDataURL("image/png");
  return rupeeGlyphCache;
}

function drawAmount(doc, amount, currency, x, y, { align = "left", fontSize = 7.5, color = C.ink, bold = false, prefix = "", glyphMm: glyphMmOverride } = {}) {
  if (currency !== "INR") {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(fontSize);
    setColor(doc, color);
    doc.text(`${prefix}${formatPdfCurrency(amount, currency, { rupeeSymbol: false })}`, x, y, { align });
    return;
  }

  const digits = inrDigits(amount);
  const glyphMm = glyphMmOverride ?? fontSize * 0.42;
  const gapMm = 0.7;
  doc.setFont("helvetica", bold ? "bold" : "normal");
  doc.setFontSize(fontSize);
  setColor(doc, color);

  const signW = prefix ? doc.getTextWidth(prefix) : 0;
  const digitsW = doc.getTextWidth(digits);
  const glyphY = y - fontSize * 0.34;

  if (align === "right") {
    doc.text(digits, x, y, { align: "right" });
    if (prefix) {
      doc.text(prefix, x - digitsW - gapMm - glyphMm - signW, y);
    }
    doc.addImage(getRupeeGlyphDataUrl(), "PNG", x - digitsW - gapMm - glyphMm, glyphY, glyphMm, glyphMm);
    return;
  }

  let cursor = x;
  if (prefix) {
    doc.text(prefix, cursor, y);
    cursor += signW;
  }
  doc.addImage(getRupeeGlyphDataUrl(), "PNG", cursor, glyphY, glyphMm, glyphMm);
  doc.text(digits, cursor + glyphMm + gapMm, y);
}

function setColor(doc, rgb) {
  doc.setTextColor(...rgb);
}

function setFill(doc, rgb) {
  doc.setFillColor(...rgb);
}

function setStroke(doc, rgb) {
  doc.setDrawColor(...rgb);
}

function drawCard(doc, x, y, w, h, r = 2) {
  setStroke(doc, C.blueBorder);
  setFill(doc, C.white);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, r, r, "FD");
}

function drawLightHeader(doc, x, y, w, h) {
  const steps = 28;
  const stepW = w / steps;
  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    const r = Math.round(C.blueSoft[0] + (C.violetSoft[0] - C.blueSoft[0]) * t * 0.55 + (C.white[0] - C.blueSoft[0]) * t * 0.35);
    const g = Math.round(C.blueSoft[1] + (C.violetSoft[1] - C.blueSoft[1]) * t * 0.55 + (C.white[1] - C.blueSoft[1]) * t * 0.35);
    const b = Math.round(C.blueSoft[2] + (C.violetSoft[2] - C.blueSoft[2]) * t * 0.55 + (C.white[2] - C.blueSoft[2]) * t * 0.35);
    setFill(doc, [r, g, b]);
    doc.rect(x + i * stepW, y, stepW + 0.25, h, "F");
  }
  setStroke(doc, C.blueBorder);
  doc.setLineWidth(0.25);
  doc.line(x, y + h, x + w, y + h);
}

function drawMetaChip(doc, label, value, x, y, w) {
  setFill(doc, C.white);
  setStroke(doc, C.blueBorder);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, 11, 1.5, 1.5, "FD");
  setFill(doc, C.blueSoft);
  doc.roundedRect(x, y, w, 11, 1.5, 1.5, "F");
  setStroke(doc, C.blueBorder);
  doc.roundedRect(x, y, w, 11, 1.5, 1.5, "S");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  setColor(doc, C.muted);
  doc.text(label.toUpperCase(), x + 2.5, y + 3.8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  setColor(doc, C.ink);
  const lines = doc.splitTextToSize(String(value), w - 5);
  doc.text(lines[0], x + 2.5, y + 8.2);
}

function drawInfoBlock(doc, title, lines, x, y, w, h) {
  setFill(doc, C.white);
  setStroke(doc, C.line);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, "FD");
  setFill(doc, C.soft);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, "F");
  setStroke(doc, C.line);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, "S");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  setColor(doc, C.blue);
  doc.text(title.toUpperCase(), x + 3, y + 4.5);
  let lineY = y + 8.5;
  lines.forEach((line, index) => {
    if (!line) return;
    doc.setFont("helvetica", index === 0 ? "bold" : "normal");
    doc.setFontSize(index === 0 ? 8.5 : 7);
    setColor(doc, index === 0 ? C.ink : C.muted);
    const wrapped = doc.splitTextToSize(String(line), w - 6);
    doc.text(wrapped[0], x + 3, lineY);
    lineY += 3.8;
  });
}

export function downloadInvoicePdf(invoice) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const cardX = 14;
  const cardW = pageW - cardX * 2;
  const pad = 5;

  const headerH = 11;
  const metaH = 13;
  const infoH = 22;
  const tableHeaderH = 7;
  const rowH = 9;
  const tableRowsH = invoice.lineItems.length * rowH;
  const totalsH = invoice.discountAmount > 0 ? 22 : 16;
  const footerH = 10;
  const cardH = headerH + metaH + infoH + tableHeaderH + tableRowsH + totalsH + footerH + pad * 2 + 6;

  const cardY = 14;
  drawCard(doc, cardX, cardY, cardW, cardH, 2.5);
  drawLightHeader(doc, cardX, cardY, cardW, headerH);

  const headerY = cardY + 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  setColor(doc, C.ink);
  doc.text(invoice.seller.name, cardX + pad, headerY);

  const rightX = cardX + cardW - pad;
  let rightCursor = rightX;

  if (invoice.status === "Paid") {
    const badgeW = 13;
    const badgeX = rightCursor - badgeW;
    setFill(doc, C.paidBg);
    setStroke(doc, C.paidBorder);
    doc.setLineWidth(0.2);
    doc.roundedRect(badgeX, cardY + 3.6, badgeW, 3.8, 0.9, 0.9, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.5);
    setColor(doc, C.paid);
    doc.text("PAID", badgeX + badgeW / 2, cardY + 6.1, { align: "center" });
    rightCursor = badgeX - 2.8;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  setColor(doc, C.muted);
  const dateText = formatDate(invoice.invoiceDate);
  doc.text(dateText, rightCursor, headerY, { align: "right" });
  rightCursor -= doc.getTextWidth(dateText) + 2.8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  setColor(doc, C.violet);
  doc.text("TAX INVOICE", rightCursor, headerY, { align: "right" });

  let y = cardY + headerH + 4;
  const chipW = (cardW - pad * 2 - 6) / 4;
  drawMetaChip(doc, "Invoice no.", invoice.invoiceNumber, cardX + pad, y, chipW);
  drawMetaChip(doc, "Type", invoice.typeLabel, cardX + pad + chipW + 2, y, chipW);
  drawMetaChip(doc, "Status", invoice.status, cardX + pad + (chipW + 2) * 2, y, chipW);
  drawMetaChip(doc, "Currency", invoice.currency, cardX + pad + (chipW + 2) * 3, y, chipW);

  y += metaH + 2;
  const colW = (cardW - pad * 2 - 3) / 2;
  const billLines = [invoice.customer.name, invoice.customer.email, invoice.customer.phone].filter(Boolean);
  const payLines = [
    invoice.paymentMethod,
    invoice.gatewayOrderId ? `Order: ${invoice.gatewayOrderId}` : null,
    invoice.gatewayPaymentId ? `Payment: ${invoice.gatewayPaymentId}` : null,
  ].filter(Boolean);

  drawInfoBlock(doc, "Bill to", billLines, cardX + pad, y, colW, infoH);
  drawInfoBlock(doc, "Payment", payLines, cardX + pad + colW + 3, y, colW, infoH);

  y += infoH + 4;
  const tableX = cardX + pad;
  const tableW = cardW - pad * 2;
  const colDesc = tableW * 0.48;
  const colQty = tableW * 0.08;
  const colRateW = tableW * 0.22;
  const qtyX = tableX + colDesc + 2;
  const rateX = tableX + colDesc + colQty + 2;
  const amountX = tableX + colDesc + colQty + colRateW + 2;
  const amountGlyphMm = 3.15;

  setFill(doc, C.blueMid);
  doc.roundedRect(tableX, y, tableW, tableHeaderH, 1, 1, "F");
  setStroke(doc, C.blueBorder);
  doc.setLineWidth(0.2);
  doc.line(tableX, y + tableHeaderH, tableX + tableW, y + tableHeaderH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  setColor(doc, C.blue);
  doc.text("DESCRIPTION", tableX + 2.5, y + 4.8);
  doc.text("QTY", qtyX, y + 4.8);
  doc.text("RATE", rateX, y + 4.8);
  doc.text("AMOUNT", amountX, y + 4.8);

  y += tableHeaderH;
  invoice.lineItems.forEach((item, index) => {
    if (index % 2 === 0) {
      setFill(doc, C.rowAlt);
      doc.rect(tableX, y, tableW, rowH, "F");
    }
    setStroke(doc, C.line);
    doc.setLineWidth(0.1);
    doc.line(tableX, y + rowH, tableX + tableW, y + rowH);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    setColor(doc, C.ink);
    const desc = doc.splitTextToSize(item.description, colDesc - 4);
    doc.text(desc[0], tableX + 2.5, y + 3.8);
    if (item.descriptionSub) {
      doc.setFontSize(6.5);
      setColor(doc, C.muted);
      const subLines = doc.splitTextToSize(item.descriptionSub, colDesc - 4);
      doc.text(subLines[0], tableX + 2.5, y + 7.2);
      doc.setFontSize(7.5);
      setColor(doc, C.ink);
    }
    doc.text(String(item.quantity), qtyX, y + 4.8);
    drawAmount(doc, item.unitPrice, invoice.currency, rateX, y + 4.8, {
      glyphMm: amountGlyphMm,
    });
    drawAmount(doc, item.amount, invoice.currency, amountX, y + 4.8, {
      bold: true,
      glyphMm: amountGlyphMm,
    });
    y += rowH;
  });

  y += 3;
  const totalsLabelX = rateX;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  setColor(doc, C.muted);
  doc.text("Subtotal", totalsLabelX, y);
  drawAmount(doc, invoice.subtotal, invoice.currency, amountX, y, {
    glyphMm: amountGlyphMm,
  });

  if (invoice.discountAmount > 0) {
    y += 4.5;
    setColor(doc, C.discount);
    doc.text(invoice.discountLabel ?? "Discount", totalsLabelX, y);
    drawAmount(doc, invoice.discountAmount, invoice.currency, amountX, y, {
      color: C.discount,
      prefix: "-",
      glyphMm: amountGlyphMm,
    });
  }

  y += 5.5;
  const paidRowH = 10;
  const paidRowY = y - 3.5;
  setFill(doc, C.soft);
  doc.rect(tableX, paidRowY, tableW, paidRowH, "F");
  setStroke(doc, C.line);
  doc.setLineWidth(0.1);
  doc.line(tableX, paidRowY + paidRowH, tableX + tableW, paidRowY + paidRowH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  setColor(doc, C.ink);
  doc.text("Amount paid", totalsLabelX, y + 1.5);
  drawAmount(doc, invoice.total, invoice.currency, amountX, y + 1.5, {
    fontSize: 10,
    color: C.blue,
    bold: true,
    glyphMm: amountGlyphMm,
  });

  y += 10;
  setStroke(doc, C.line);
  doc.setLineWidth(0.15);
  doc.line(tableX, y, tableX + tableW, y);
  y += 4;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  setColor(doc, C.muted);
  doc.text(
    "Inclusive of applicable taxes · Computer-generated invoice · No signature required",
    tableX,
    y,
  );
  y += 3.2;
  doc.text(`Billing support: ${invoice.seller.supportEmail}`, tableX, y);

  doc.save(`SmartScore-Invoice-${invoice.invoiceNumber}.pdf`);
}
