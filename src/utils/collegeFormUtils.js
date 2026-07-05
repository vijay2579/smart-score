export const SEMESTERS = Array.from({ length: 8 }, (_, i) => i + 1);

export const SEMESTER_OPTIONS = SEMESTERS.map((sem) => ({ value: sem, label: `Semester ${sem}` }));

export function collegeLabel(college) {
  return college?.canonical_name ?? "";
}

export function collegeDescription(college) {
  return [college.short_name, college.city, college.kea_code ? `KEA ${college.kea_code}` : null]
    .filter(Boolean)
    .join(" • ");
}

export function filterByQuery(list, query, fields) {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) =>
    fields.some((field) => String(item[field] ?? "").toLowerCase().includes(q)),
  );
}
