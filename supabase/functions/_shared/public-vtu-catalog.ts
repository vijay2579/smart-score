export const VTU_UNIVERSITY_ID = "3ab5faeb-746d-471e-a626-bfa79ce126b3";
export const VTU_BE_PROGRAM_ID = "a4f19e30-8dea-42ba-9f6c-8731daf3eae8";
export const MAX_PUBLIC_CATALOG_RESPONSE_BYTES = 128 * 1024;

export type PublicCatalogRequest =
  | { action: "branches" }
  | { action: "semesters"; branchId: string }
  | { action: "subjects"; branchId: string; semester: number; search: string };

export type PublicCatalogParseResult =
  | { ok: true; request: PublicCatalogRequest }
  | { ok: false; error: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function boundedLabel(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function serializePublicCatalogResponse(body: unknown): string {
  const serialized = JSON.stringify(body);
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > MAX_PUBLIC_CATALOG_RESPONSE_BYTES) {
    throw new RangeError("Public catalog response exceeds its size limit.");
  }
  return serialized;
}

export function parsePublicCatalogRequest(value: unknown): PublicCatalogParseResult {
  if (!isRecord(value) || typeof value.action !== "string") {
    return { ok: false, error: "Invalid catalog request." };
  }

  if (value.action === "branches") {
    return { ok: true, request: { action: "branches" } };
  }

  if (value.action !== "semesters" && value.action !== "subjects") {
    return { ok: false, error: "Unsupported catalog request." };
  }

  if (typeof value.branchId !== "string" || !UUID_PATTERN.test(value.branchId)) {
    return { ok: false, error: "Choose a valid VTU branch." };
  }

  if (value.action === "semesters") {
    return { ok: true, request: { action: "semesters", branchId: value.branchId } };
  }

  const rawSemester = value.semester;
  const semester = typeof rawSemester === "number"
    ? rawSemester
    : typeof rawSemester === "string" && rawSemester.trim()
      ? Number(rawSemester)
      : Number.NaN;
  if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
    return { ok: false, error: "Choose a semester from 1 to 8." };
  }

  if (value.search != null && typeof value.search !== "string") {
    return { ok: false, error: "Invalid subject search." };
  }

  const search = typeof value.search === "string" ? value.search.trim().slice(0, 80) : "";
  return {
    ok: true,
    request: { action: "subjects", branchId: value.branchId, semester, search },
  };
}

export function sanitizePublicBranches(rows: unknown[]): Array<{ id: string; name: string; code: string | null }> {
  return rows.flatMap((value) => {
    if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string") return [];
    const name = boundedLabel(value.name, 160);
    if (!name) return [];
    return [{
      id: boundedLabel(value.id, 64),
      name,
      code: typeof value.code === "string" ? boundedLabel(value.code, 64) : null,
    }];
  }).slice(0, 32);
}

export function sanitizePublicSemesters(rows: unknown[]): number[] {
  return [...new Set(rows.flatMap((value) => {
    const raw = isRecord(value) ? Number(value.semester) : Number.NaN;
    return Number.isInteger(raw) && raw >= 1 && raw <= 8 ? [raw] : [];
  }))].sort((a, b) => a - b);
}

export function sanitizePublicSubjects(rows: unknown[]): Array<{
  id: string;
  canonical_name: string;
  full_name: string | null;
  semester: number | null;
  scheme_names: string[];
  paper_count: number;
  exact_semester: boolean;
}> {
  return rows.flatMap((value) => {
    if (!isRecord(value) || typeof value.id !== "string") return [];
    const canonicalName = typeof value.canonical_name === "string" ? boundedLabel(value.canonical_name, 160) : "";
    const fullName = typeof value.full_name === "string" ? boundedLabel(value.full_name, 240) : null;
    if (!canonicalName && !fullName) return [];

    const rawSemester = Number(value.semester);
    const semester = Number.isInteger(rawSemester) && rawSemester >= 1 && rawSemester <= 8 ? rawSemester : null;
    const schemeNames = Array.isArray(value.scheme_names)
      ? [...new Set(value.scheme_names
        .filter((name): name is string => typeof name === "string" && name.trim().length > 0)
        .map((name) => boundedLabel(name, 80)))].slice(0, 8)
      : [];

    // Aggregate count only (how many completed past papers exist) so the app
    // can choose a sensible default subject. Never return question, answer,
    // price, paper path, or user fields from the underlying RPC row.
    const rawPaperCount = Number(value.paper_count);
    const paperCount = Number.isFinite(rawPaperCount) && rawPaperCount > 0 ? Math.min(Math.floor(rawPaperCount), 500) : 0;

    return [{ id: boundedLabel(value.id, 64), canonical_name: canonicalName, full_name: fullName, semester, scheme_names: schemeNames, paper_count: paperCount, exact_semester: value.exact_semester === true }];
  // Match the get_subject_options RPC LIMIT (200). A lower cap silently
  // dropped alphabetically-later subjects (e.g. BEE401 "Electric Motors"
  // is #65 of 171 for EEE Sem 4) so the picker could never select them.
  }).slice(0, 200);
}
