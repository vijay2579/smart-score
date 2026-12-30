// Only the courses below have been compared with the linked official VTU PDF.
// A matching course code or an official URL alone does not verify stored text.
const OFFICIAL_INDEX = "https://vtu.ac.in/b-e-scheme-syllabus/";
const CHECKED_AT = "2026-12-30";
const VERIFIED_CONTENT = Object.freeze({
  "2022:BCS302": {
    officialUrl: "https://vtu.ac.in/pdf/2022_3to8/2csessyll.pdf",
    sha256: "b747de0dece1ee0391328d63a16c12d557b15221c3012976f7597c53bf73d00f",
  },
  "2022:BCS403": {
    officialUrl: "https://vtu.ac.in/pdf/2022_3to8/2csessyll.pdf",
    sha256: "a309ece2b017be8fbc3155214ff5f97002265b7dd312ecd52178a4b40a8f4b95",
  },
  "2025:1BCS303": {
    officialUrl: "https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf",
    sha256: "3616dcb5f0cd864a0e254d96b5505b69a61e5140c5d74584188f703932cb6020",
  },
  "2025:1BCS402": {
    officialUrl: "https://vtu.ac.in/pdf/2025syll3to8/4csesyll.pdf",
    sha256: "bdb2912aad5bea31a950b77e115be66703013178b095d66014ece6ffc6f0e0a6",
  },
});

/**
 * Verify the exact audited UTF-8 content with the standard Web Crypto digest.
 * This is source attribution only, never an authentication or entitlement check.
 * Changed/unreviewed text retains an honest reference link, not a verified badge.
 */
export async function getVtuSyllabusProvenance({ scheme, code, content } = {}) {
  const key = `${Number(scheme)}:${String(code ?? "").trim().toUpperCase()}`;
  const reference = VERIFIED_CONTENT[key];
  const result = {
    officialUrl: reference?.officialUrl ?? OFFICIAL_INDEX,
    verifiedAt: null,
    contentVerified: false,
  };
  if (!reference || typeof content !== "string" || !content || content.length > 500000) return result;
  if (!globalThis.crypto?.subtle || typeof TextEncoder === "undefined") return result;

  try {
    const bytes = new TextEncoder().encode(content);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (actual === reference.sha256) {
      result.contentVerified = true;
      result.verifiedAt = CHECKED_AT;
    }
  } catch {
    // Unavailable browser capabilities must never manufacture verification.
  }
  return result;
}
