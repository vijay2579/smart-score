function splitTableRow(line) {
  return String(line)
    .split("|")
    .map((cell) => cell.trim())
    .filter((cell, index, cells) => cell !== "" || index < cells.length - 1);
}

function isTableLine(line) {
  if (typeof line !== "string") return false;
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes("|")) return false;
  return splitTableRow(trimmed).length >= 2;
}

function isTableCaptionLine(line) {
  if (typeof line !== "string") return false;
  const trimmed = line.trim();
  if (!trimmed || trimmed.includes("|")) return false;
  return /^table\b/i.test(trimmed);
}

function parsePipeTableLines(lines) {
  const rows = lines.map((line) => splitTableRow(line)).filter((row) => row.length >= 2);
  if (rows.length < 2) return null;

  return {
    headers: rows[0],
    rows: rows.slice(1),
  };
}

/** Pull pipe-delimited table blocks out of plain text (works on existing DB rows). */
export function extractTablesFromText(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { prose: typeof text === "string" ? text : "", tables: [] };
  }

  const lines = text.split("\n");
  const proseLines = [];
  const tables = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (isTableLine(line)) {
      let label = null;
      const previousLine = proseLines.length ? proseLines[proseLines.length - 1] : null;
      if (isTableCaptionLine(previousLine)) {
        label = previousLine.trim();
        proseLines.pop();
      }

      const tableLines = [];
      while (index < lines.length && isTableLine(lines[index])) {
        tableLines.push(lines[index]);
        index += 1;
      }

      const parsed = parsePipeTableLines(tableLines);
      if (parsed) {
        tables.push(label ? { label, ...parsed } : parsed);
      } else {
        proseLines.push(...tableLines);
      }
      continue;
    }

    proseLines.push(line);
    index += 1;
  }

  return {
    prose: proseLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    tables,
  };
}

export function normalizeQuestionTable(raw) {
  if (!raw || typeof raw !== "object") return null;

  const headers = Array.isArray(raw.headers)
    ? raw.headers.map((cell) => String(cell ?? "").trim()).filter(Boolean)
    : [];

  const rows = Array.isArray(raw.rows)
    ? raw.rows
        .map((row) =>
          Array.isArray(row) ? row.map((cell) => String(cell ?? "").trim()) : null,
        )
        .filter((row) => row && row.length >= 2)
    : [];

  if (headers.length < 2 && rows.length === 0) return null;

  const resolvedHeaders = headers.length >= 2 ? headers : rows[0] ?? [];
  const resolvedRows = headers.length >= 2 ? rows : rows.slice(1);

  if (resolvedHeaders.length < 2 || resolvedRows.length === 0) return null;

  return {
    label: typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : null,
    headers: resolvedHeaders,
    rows: resolvedRows,
  };
}

export function getExplicitQuestionTables(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeQuestionTable).filter(Boolean);
}

/** Split a text field into prose + tables; prefer explicit `content.tables` when present. */
export function splitTextAndTables(text) {
  const { prose, tables } = extractTablesFromText(text ?? "");
  return {
    text: prose || null,
    tables,
  };
}

export function collectQuestionTables(structured) {
  if (!structured) return [];

  const explicit = getExplicitQuestionTables(structured.tables);
  if (explicit.length > 0) return explicit;

  const tables = [];
  for (const field of [structured.stem, structured.context]) {
    tables.push(...splitTextAndTables(field ?? "").tables);
  }
  for (const part of structured.sub_parts ?? []) {
    tables.push(...splitTextAndTables(part.text ?? "").tables);
  }
  return tables;
}

export function proseWithoutTables(text) {
  return splitTextAndTables(text ?? "").text;
}
