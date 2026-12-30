import { STUDENT_PAGES, normalizePageAccess } from "../../../lib/pageAccess.js";

const PAGE_ACCESS_KEYS = new Set(STUDENT_PAGES.map(({ key }) => key));

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function normalizePageAccessResponse(payload) {
  return normalizePageAccess(payload?.data);
}

export function validatePageAccessSettings(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, message: "Page access settings must be a flat object." };
  }

  const keys = Object.keys(payload);
  if (keys.length !== STUDENT_PAGES.length || keys.some((key) => !PAGE_ACCESS_KEYS.has(key))) {
    return { ok: false, message: "Page access settings must include exactly all student pages." };
  }

  if (keys.some((key) => typeof payload[key] !== "boolean")) {
    return { ok: false, message: "Each page access setting must be true or false." };
  }

  return {
    ok: true,
    value: Object.fromEntries(STUDENT_PAGES.map(({ key }) => [key, payload[key]])),
  };
}
