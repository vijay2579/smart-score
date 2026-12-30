import { publicEdgeRequest } from "./publicEdgeRequest";
import { getReadAccessToken } from "./readSession";
import { pageKeyForPath } from "../lib/pageAccess";

export function currentAcademicPage(fallback, allowed) {
  const key = typeof window === "undefined" ? null : pageKeyForPath(window.location.pathname);
  return allowed.includes(key) ? key : fallback;
}

export async function studentPageRead(body, signal) {
  const result = await publicEdgeRequest("student-page-data", body, {
    signal,
    accessToken: getReadAccessToken(),
  });
  if (result.error) return result;
  if (!result.data || !Object.hasOwn(result.data, "data")) {
    return { error: { status: "CUSTOM_ERROR", error: "The academic data service returned an invalid response." } };
  }
  return { data: result.data.data };
}
