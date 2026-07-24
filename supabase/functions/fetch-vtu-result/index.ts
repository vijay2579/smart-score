// Fetch a VTU provisional result (CAPTCHA solved by the student in the app),
// parse the HTML marksheet, and upsert into student_result_* via the
// existing upsert_my_result_semester RPC (runs as the signed-in user).
//
// Deploy: supabase functions deploy fetch-vtu-result
//
// Actions:
//   list_exams  — discover current CBCS result portals
//   start       — open a VTU session + return captcha image (base64)
//   submit      — POST USN + captcha, parse, save semester(s)
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

// VTU omits its Sectigo intermediate; embed CA PEMs so Edge can verify TLS.
const VTU_CA_CERTS: string[] = [
  `-----BEGIN CERTIFICATE-----
MIIGTDCCBDSgAwIBAgIQOXpmzCdWNi4NqofKbqvjsTANBgkqhkiG9w0BAQwFADBf
MQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQD
Ey1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYw
HhcNMjEwMzIyMDAwMDAwWhcNMzYwMzIxMjM1OTU5WjBgMQswCQYDVQQGEwJHQjEY
MBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTcwNQYDVQQDEy5TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gQ0EgRFYgUjM2MIIBojANBgkqhkiG9w0B
AQEFAAOCAY8AMIIBigKCAYEAljZf2HIz7+SPUPQCQObZYcrxLTHYdf1ZtMRe7Yeq
RPSwygz16qJ9cAWtWNTcuICc++p8Dct7zNGxCpqmEtqifO7NvuB5dEVexXn9RFFH
12Hm+NtPRQgXIFjx6MSJcNWuVO3XGE57L1mHlcQYj+g4hny90aFh2SCZCDEVkAja
EMMfYPKuCjHuuF+bzHFb/9gV8P9+ekcHENF2nR1efGWSKwnfG5RawlkaQDpRtZTm
M64TIsv/r7cyFO4nSjs1jLdXYdz5q3a4L0NoabZfbdxVb+CUEHfB0bpulZQtH1Rv
38e/lIdP7OTTIlZh6OYL6NhxP8So0/sht/4J9mqIGxRFc0/pC8suja+wcIUna0HB
pXKfXTKpzgis+zmXDL06ASJf5E4A2/m+Hp6b84sfPAwQ766rI65mh50S0Di9E3Pn
2WcaJc+PILsBmYpgtmgWTR9eV9otfKRUBfzHUHcVgarub/XluEpRlTtZudU5xbFN
xx/DgMrXLUAPaI60fZ6wA+PTAgMBAAGjggGBMIIBfTAfBgNVHSMEGDAWgBRWc1hk
lfmSGrASKgRieaFAFYghSTAdBgNVHQ4EFgQUaMASFhgOr872h6YyV6NGUV3LBycw
DgYDVR0PAQH/BAQDAgGGMBIGA1UdEwEB/wQIMAYBAf8CAQAwHQYDVR0lBBYwFAYI
KwYBBQUHAwEGCCsGAQUFBwMCMBsGA1UdIAQUMBIwBgYEVR0gADAIBgZngQwBAgEw
VAYDVR0fBE0wSzBJoEegRYZDaHR0cDovL2NybC5zZWN0aWdvLmNvbS9TZWN0aWdv
UHVibGljU2VydmVyQXV0aGVudGljYXRpb25Sb290UjQ2LmNybDCBhAYIKwYBBQUH
AQEEeDB2ME8GCCsGAQUFBzAChkNodHRwOi8vY3J0LnNlY3RpZ28uY29tL1NlY3Rp
Z29QdWJsaWNTZXJ2ZXJBdXRoZW50aWNhdGlvblJvb3RSNDYucDdjMCMGCCsGAQUF
BzABhhdodHRwOi8vb2NzcC5zZWN0aWdvLmNvbTANBgkqhkiG9w0BAQwFAAOCAgEA
YtOC9Fy+TqECFw40IospI92kLGgoSZGPOSQXMBqmsGWZUQ7rux7cj1du6d9rD6C8
ze1B2eQjkrGkIL/OF1s7vSmgYVafsRoZd/IHUrkoQvX8FZwUsmPu7amgBfaY3g+d
q1x0jNGKb6I6Bzdl6LgMD9qxp+3i7GQOnd9J8LFSietY6Z4jUBzVoOoz8iAU84OF
h2HhAuiPw1ai0VnY38RTI+8kepGWVfGxfBWzwH9uIjeooIeaosVFvE8cmYUB4TSH
5dUyD0jHct2+8ceKEtIoFU/FfHq/mDaVnvcDCZXtIgitdMFQdMZaVehmObyhRdDD
4NQCs0gaI9AAgFj4L9QtkARzhQLNyRf87Kln+YU0lgCGr9HLg3rGO8q+Y4ppLsOd
unQZ6ZxPNGIfOApbPVf5hCe58EZwiWdHIMn9lPP6+F404y8NNugbQixBber+x536
WrZhFZLjEkhp7fFXf9r32rNPfb74X/U90Bdy4lzp3+X1ukh1BuMxA/EEhDoTOS3l
7ABvc7BYSQubQ2490OcdkIzUh3ZwDrakMVrbaTxUM2p24N6dB+ns2zptWCva6jzW
r8IWKIMxzxLPv5Kt3ePKcUdvkBU/smqujSczTzzSjIoR5QqQA6lN1ZRSnuHIWCvh
JEltkYnTAH41QJ6SAWO66GrrUESwN/cgZzL4JLEqz1Y=
-----END CERTIFICATE-----`,
  `-----BEGIN CERTIFICATE-----
MIIFijCCA3KgAwIBAgIQdY39i658BwD6qSWn4cetFDANBgkqhkiG9w0BAQwFADBf
MQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQD
Ey1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYw
HhcNMjEwMzIyMDAwMDAwWhcNNDYwMzIxMjM1OTU5WjBfMQswCQYDVQQGEwJHQjEY
MBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQDEy1TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYwggIiMA0GCSqGSIb3DQEB
AQUAA4ICDwAwggIKAoICAQCTvtU2UnXYASOgHEdCSe5jtrch/cSV1UgrJnwUUxDa
ef0rty2k1Cz66jLdScK5vQ9IPXtamFSvnl0xdE8H/FAh3aTPaE8bEmNtJZlMKpnz
SDBh+oF8HqcIStw+KxwfGExxqjWMrfhu6DtK2eWUAtaJhBOqbchPM8xQljeSM9xf
iOefVNlI8JhD1mb9nxc4Q8UBUQvX4yMPFF1bFOdLvt30yNoDN9HWOaEhUTCDsG3X
ME6WW5HwcCSrv0WBZEMNvSE6Lzzpng3LILVCJ8zab5vuZDCQOc2TZYEhMbUjUDM3
IuM47fgxMMxF/mL50V0yeUKH32rMVhlATc6qu/m1dkmU8Sf4kaWD5QazYw6A3OAS
VYCmO2a0OYctyPDQ0RTp5A1NDvZdV3LFOxxHVp3i1fuBYYzMTYCQNFu31xR13NgE
SJ/AwSiItOkcyqex8Va3e0lMWeUgFaiEAin6OJRpmkkGj80feRQXEgyDet4fsZfu
+Zd4KKTIRJLpfSYFplhym3kT2BFfrsU4YjRosoYwjviQYZ4ybPUHNs2iTG7sijbt
8uaZFURww3y8nDnAtOFr94MlI1fZEoDlSfB1D++N6xybVCi0ITz8fAr/73trdf+L
HaAZBav6+CuBQug4urv7qv094PPK306Xlynt8xhW6aWWrL3DkJiy4Pmi1KZHQ3xt
zwIDAQABo0IwQDAdBgNVHQ4EFgQUVnNYZJX5khqwEioEYnmhQBWIIUkwDgYDVR0P
AQH/BAQDAgGGMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQEMBQADggIBAC9c
mTz8Bl6MlC5w6tIyMY208FHVvArzZJ8HXtXBc2hkeqK5Duj5XYUtqDdFqij0lgVQ
YKlJfp/imTYpE0RHap1VIDzYm/EDMrraQKFz6oOht0SmDpkBm+S8f74TlH7Kph52
gDY9hAaLMyZlbcp+nv4fjFg4exqDsQ+8FxG75gbMY/qB8oFM2gsQa6H61SilzwZA
Fv97fRheORKkU55+MkIQpiGRqRxOF3yEvJ+M0ejf5lG5Nkc/kLnHvALcWxxPDkjB
JYOcCj+esQMzEhonrPcibCTRAUH4WAP+JWgiH5paPHxsnnVI84HxZmduTILA7rpX
DhjvLpr3Etiga+kFpaHpaPi8TD8SHkXoUsCjvxInebnMMTzD9joiFgOgyY9mpFui
TdaBJQbpdqQACj7LzTWb4OE4y2BThihCQRxEV+ioratF4yUQvNs+ZUH7G6aXD+u5
dHn5HrwdVw1Hr8Mvn4dGp+smWg9WY7ViYG4A++MnESLn/pmPNPW56MORcr3Ywx65
LvKRRFHQV80MNNVIIb/bE/FmJUNS0nAiNs2fxBx1IK1jcmMGDw4nztJqDby1ORrp
0XZ60Vzk50lJLVU3aPAaOpg+VBeHVOmmJ1CJeyAvP/+/oYtKR5j/K3tJPsMpRmAY
QqszKbrAKbkTidOIijlBO8n9pu0f9GBj39ItVQGL
-----END CERTIFICATE-----`,
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VTU_ORIGIN = "https://results.vtu.ac.in";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const DEFAULT_EXAMS = [
  { id: "MJ26cbcs", label: "May/June 2026 · CBCS", path: "MJ26cbcs" },
  { id: "MJ26rvcbcs", label: "May/June 2026 · CBCS Revaluation", path: "MJ26rvcbcs" },
  { id: "D25J26Ecbcs", label: "Dec 2025 / Jan 2026 · CBCS", path: "D25J26Ecbcs" },
  { id: "D25J26RVcbcs", label: "Dec 2025 / Jan 2026 · CBCS Revaluation", path: "D25J26RVcbcs" },
];

const VALID_GRADES = new Set([
  "O",
  "S",
  "A+",
  "A",
  "B+",
  "B",
  "C",
  "P",
  "E",
  "F",
  "X",
  "I",
  "W",
]);

// deno-lint-ignore no-explicit-any
function httpError(status: number, message: string): any {
  // deno-lint-ignore no-explicit-any
  const err: any = new Error(message);
  err.status = status;
  return err;
}

// deno-lint-ignore no-explicit-any
function jsonResponse(body: any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

// Reuse one client — createHttpClient is supported on Supabase Edge; we
// supply the missing Sectigo intermediate/root because VTU omits them.
let cachedHttpClient: Deno.HttpClient | null | undefined;

function getHttpClient(): Deno.HttpClient | null {
  if (cachedHttpClient !== undefined) return cachedHttpClient;
  try {
    cachedHttpClient = Deno.createHttpClient({ caCerts: VTU_CA_CERTS });
  } catch {
    cachedHttpClient = null;
  }
  return cachedHttpClient;
}

async function vtuFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const client = getHttpClient();
  if (!client) {
    throw httpError(
      502,
      "TLS client unavailable in this runtime (cannot trust VTU certificate chain).",
    );
  }

  const headers = new Headers(init.headers ?? {});
  if (!headers.has("User-Agent")) headers.set("User-Agent", USER_AGENT);
  if (!headers.has("Accept")) {
    headers.set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
  }

  const timeoutMs = 20000;
  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const signal =
      init.signal ??
      (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
        ? AbortSignal.timeout(timeoutMs)
        : undefined);

    // deno-lint-ignore no-explicit-any
    const opts: any = { ...init, headers, client, signal };
    try {
      return await fetch(url, opts);
    } catch (error) {
      lastError = error;
      const message = String((error as Error)?.message ?? error ?? "");
      const transient = /abort|timed?\s*out|network|connection|reset|tls|http2/i.test(message);
      if (!transient || attempt >= maxAttempts) {
        if (/abort|timed?\s*out/i.test(message)) {
          throw httpError(504, "VTU portal timed out. Tap Refresh image and try again.");
        }
        throw error;
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function isLikelyImageBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return true;
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // GIF
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return true;
  // WEBP (RIFF....WEBP)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

function normalizeUsn(value: unknown): string {
  let usn = String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

  if (usn.length === 10) {
    const chars = usn.split("");
    const asDigit = (ch: string) => (ch === "O" ? "0" : ch === "I" || ch === "L" ? "1" : ch);
    chars[0] = asDigit(chars[0]);
    chars[3] = asDigit(chars[3]);
    chars[4] = asDigit(chars[4]);
    chars[7] = asDigit(chars[7]);
    chars[8] = asDigit(chars[8]);
    chars[9] = asDigit(chars[9]);
    usn = chars.join("");
  }

  return usn;
}

function isValidUsn(usn: string): boolean {
  return /^[1-9][A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{3}$/.test(usn);
}

function sanitizeExamPath(raw: unknown): string {
  const path = String(raw ?? "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!/^[A-Za-z0-9._-]{2,64}$/.test(path)) {
    throw httpError(400, "Invalid exam path.");
  }
  return path;
}

function encodeJsToken(year = new Date().getFullYear()): string {
  return btoa(`student_access_${year}`);
}

function decodeHtmlEntities(text: string): string {
  let out = String(text ?? "");
  // VTU sometimes double-encodes (&amp;amp;).
  for (let i = 0; i < 4; i += 1) {
    const next = out
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
    if (next === out) break;
    out = next;
  }
  return out;
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function pickCookie(setCookieHeaders: string[]): string | null {
  const parts: string[] = [];
  for (const header of setCookieHeaders) {
    const first = header.split(";")[0]?.trim();
    if (first && first.includes("=")) parts.push(first);
  }
  return parts.length ? parts.join("; ") : null;
}

function extractSetCookies(res: Response): string[] {
  // Deno/Undici: getSetCookie when available; else parse set-cookie once.
  // deno-lint-ignore no-explicit-any
  const headers = res.headers as any;
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie() as string[];
  }
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function gradeFromTotal(total: number | null, resultFlag: string): string {
  const flag = resultFlag.toUpperCase();
  if (flag === "F") return "F";
  if (flag === "X" || flag === "I" || flag === "W") return flag;
  // VTU uses "A" for Absent on some portals.
  if (flag === "A" && (total == null || total < 40)) return "X";
  if (total == null || !Number.isFinite(total)) {
    return flag === "P" ? "P" : "F";
  }
  // 2021/2022 scheme absolute-grade bands (out of 100).
  if (total >= 90) return "O";
  if (total >= 80) return "A+";
  if (total >= 70) return "A";
  if (total >= 60) return "B+";
  if (total >= 55) return "B";
  if (total >= 50) return "C";
  if (total >= 40) return "P";
  return "F";
}

function guessCredits(code: string, name: string): number {
  const c = code.toUpperCase();
  const n = name.toLowerCase();
  if (/lab|practical|workshop/.test(n) || /LAB|L$/.test(c) || /L\d*$/.test(c)) return 1;
  if (/project|internship|seminar|mini.?project/.test(n)) return 3;
  if (/english|kannada|constitution|environmental|soft.?skill|universal/.test(n)) return 1;
  return 3;
}

function parseNumber(raw: string): number | null {
  const n = Number(String(raw).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function normalizeGrade(raw: string): string | null {
  const g = String(raw ?? "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/ABSENT|AB/, "X");
  if (VALID_GRADES.has(g)) return g;
  if (g === "PASS") return "P";
  if (g === "FAIL") return "F";
  return null;
}

type SubjectRow = {
  subject_code: string;
  subject_name: string;
  credits: number;
  grade: string;
  ia?: number | null;
  ea?: number | null;
  total?: number | null;
};

type ParsedSemester = {
  semester: number;
  sgpa: number | null;
  subjects: SubjectRow[];
};

type ParsedResult = {
  fullName: string;
  usn: string;
  collegeCode: string;
  collegeName: string | null;
  branchCode: string;
  branchName: string | null;
  schemeLabel: string | null;
  examSession: string;
  semesters: ParsedSemester[];
};

function extractLabelValue(html: string, label: RegExp): string | null {
  const flags = label.flags.includes("i") ? label.flags : `${label.flags}i`;

  // Label then value in following text node / after closing tag.
  const afterTag = new RegExp(
    `${label.source}\\s*[:：]?\\s*</[^>]+>\\s*([^<]+)`,
    flags,
  );
  const m1 = html.match(afterTag);
  if (m1?.[1]) {
    const value = stripTags(m1[1]).replace(/^[:：\s]+/, "").trim();
    if (value) return value;
  }

  // <td>Label</td><td>: VALUE</td> or <td>Label</td><td>VALUE</td>
  const adjacentTd = new RegExp(
    `<t[dh][^>]*>\\s*${label.source}\\s*</t[dh]>\\s*<t[dh][^>]*>\\s*([^<]+)</t[dh]>`,
    flags,
  );
  const m2 = html.match(adjacentTd);
  if (m2?.[1]) {
    const value = stripTags(m2[1]).replace(/^[:：\s]+/, "").trim();
    if (value.length >= 2) return value;
  }

  // <td>Label</td><td>:</td><td>VALUE</td>
  const tripleTd = new RegExp(
    `<t[dh][^>]*>\\s*${label.source}\\s*</t[dh]>\\s*<t[dh][^>]*>\\s*[:：\\s]*</t[dh]>\\s*<t[dh][^>]*>\\s*([^<]+)</t[dh]>`,
    flags,
  );
  const m3 = html.match(tripleTd);
  if (m3?.[1]) {
    const value = stripTags(m3[1]).replace(/^[:：\s]+/, "").trim();
    if (value.length >= 2) return value;
  }

  // Same cell: Student Name : JOHN DOE
  const sameCell = new RegExp(
    `<t[dh][^>]*>[^<]*${label.source}[^<]*[:：]\\s*([^<]+)</t[dh]>`,
    flags,
  );
  const m4 = html.match(sameCell);
  if (m4?.[1]) {
    const value = stripTags(m4[1]).replace(/^[:：\s]+/, "").trim();
    if (value) return value;
  }

  const plain = stripTags(html);
  const m5 = plain.match(new RegExp(`${label.source}\\s*[:：]\\s*([^\\n|]+)`, "i"));
  if (m5?.[1]) {
    const value = m5[1].replace(/^[:：\s]+/, "").trim();
    if (value) return value;
  }

  return null;
}

function cleanPersonName(raw: string | null | undefined): string {
  let name = String(raw ?? "")
    .replace(/^[:：\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  // Drop trailing labels accidentally captured.
  name = name.replace(/\b(University Seat Number|USN|Semester|Father|Mother).*$/i, "").trim();
  if (name.length < 2) return "";
  if (/^(name|student|na|n\/a|-)$/i.test(name)) return "";
  return name;
}

function extractStudentName(html: string): string {
  const candidates = [
    extractLabelValue(html, /Student\s*Name/i),
    extractLabelValue(html, /Name\s*of\s*(?:the\s*)?Student/i),
    extractLabelValue(html, /Candidate\s*Name/i),
  ];

  for (const candidate of candidates) {
    const cleaned = cleanPersonName(candidate);
    if (cleaned) return cleaned;
  }

  // Gist/legacy layout: early <td> values after labels.
  const tds = [...html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
    stripTags(m[1] ?? "").replace(/^[:：\s]+/, "").trim(),
  );
  for (let i = 0; i < tds.length; i += 1) {
    if (/^student\s*name$/i.test(tds[i]) && tds[i + 1]) {
      const cleaned = cleanPersonName(tds[i + 1] === ":" || tds[i + 1] === "：" ? tds[i + 2] : tds[i + 1]);
      if (cleaned) return cleaned;
    }
  }

  // Broad plain-text: "Student Name : X"
  const plain = stripTags(html);
  const m = plain.match(/Student\s*Name\s*[:：]\s*([A-Za-z][A-Za-z .'-]{1,60})/i);
  return cleanPersonName(m?.[1] ?? "");
}

function cleanMetaValue(raw: string | null | undefined): string | null {
  const value = String(raw ?? "")
    .replace(/^[:：\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (value.length < 2) return null;
  if (/^(na|n\/a|-|null|undefined)$/i.test(value)) return null;
  return value;
}

function extractCollegeName(html: string): string | null {
  return cleanMetaValue(
    extractLabelValue(html, /College\s*Name/i) ||
      extractLabelValue(html, /Name\s*of\s*(?:the\s*)?College/i),
  );
}

function extractBranchName(html: string): string | null {
  return cleanMetaValue(
    extractLabelValue(html, /Branch\s*(?:Name)?/i) ||
      extractLabelValue(html, /Programme|Program(?:me)?\s*Name/i),
  );
}

function extractSchemeLabel(html: string): string | null {
  const value = cleanMetaValue(
    extractLabelValue(html, /Scheme/i) || extractLabelValue(html, /Regulation/i),
  );
  if (!value) return null;
  // Avoid grabbing long unrelated lines.
  if (value.length > 40) return value.slice(0, 40).trim();
  return value;
}

/** Find inner HTML of a div opened at `openEnd`, respecting nested divs. */
function sliceBalancedDivInner(html: string, openEnd: number): { inner: string; end: number } | null {
  let depth = 1;
  let pos = openEnd;
  while (pos < html.length && depth > 0) {
    const nextOpen = html.toLowerCase().indexOf("<div", pos);
    const nextClose = html.toLowerCase().indexOf("</div>", pos);
    if (nextClose === -1) return null;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1;
      pos = nextOpen + 4;
    } else {
      depth -= 1;
      if (depth === 0) {
        return { inner: html.slice(openEnd, nextClose), end: nextClose + 6 };
      }
      pos = nextClose + 6;
    }
  }
  return null;
}

function findClassDivInners(html: string, className: string): string[] {
  // Require a class token boundary so "divTable" does not match "divTableCell".
  const re = new RegExp(
    `<div[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>`,
    "gi",
  );
  const inners: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const sliced = sliceBalancedDivInner(html, match.index + match[0].length);
    if (!sliced) continue;
    inners.push(sliced.inner);
    re.lastIndex = Math.max(re.lastIndex, sliced.end);
  }
  return inners;
}

function guessTableWidth(cellCount: number): number | null {
  for (const width of [7, 6, 5, 4]) {
    if (cellCount >= width && cellCount % width === 0) return width;
  }
  return null;
}

function parseDivTableRows(html: string): string[][] {
  const rowInners = findClassDivInners(html, "divTableRow");
  const allRows: string[][] = [];

  for (const rowHtml of rowInners) {
    const cellInners = findClassDivInners(rowHtml, "divTableCell");
    const cells =
      cellInners.length > 0
        ? cellInners.map((c) => stripTags(c))
        : [...rowHtml.matchAll(/<div[^>]*class=["'][^"']*\bdivTableCell\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)].map(
            (c) => stripTags(c[1] ?? ""),
          );
    if (cells.length >= 2) allRows.push(cells);
  }

  const flat = findClassDivInners(html, "divTableCell").map((c) => stripTags(c));
  if (!allRows.length && flat.length) {
    const width = guessTableWidth(flat.length);
    if (width) {
      for (let i = 0; i + width <= flat.length; i += width) {
        allRows.push(flat.slice(i, i + width));
      }
    } else if (flat.length >= 4) {
      allRows.push(flat);
    }
  }

  return allRows;
}

function parseHtmlTableRows(html: string): string[][] {
  const rows: string[][] = [];
  const chunks = html.split(/<tr\b[^>]*>/i);
  for (let i = 1; i < chunks.length; i += 1) {
    const chunk = chunks[i].split(/<\/tr>/i)[0] ?? chunks[i];
    const cells = [...chunk.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
      stripTags(c[1] ?? ""),
    );
    if (cells.length >= 2) rows.push(cells);
  }
  return rows;
}

function isHeaderRow(cells: string[]): boolean {
  const joined = cells.join(" ").toLowerCase();
  if (looksLikeSubjectCode(cells[0] ?? "")) return false;
  return (
    joined.includes("subject code") ||
    joined.includes("subject name") ||
    (joined.includes("subject") && joined.includes("code")) ||
    joined.includes("internal") ||
    joined.includes("external") ||
    joined.includes("cie") ||
    joined.includes("see") ||
    (joined.includes("grade") && joined.includes("result"))
  );
}

function looksLikeSubjectCode(raw: string): boolean {
  const code = String(raw ?? "")
    .toUpperCase()
    .replace(/\s+/g, "");
  // 21CS32, BCS301, BMATS101, 18MAT11, BPHYE102, etc.
  if (!/^[A-Z0-9]{4,14}$/.test(code)) return false;
  if (!/[A-Z]/.test(code) || !/\d/.test(code)) return false;
  if (/^\d{4,}$/.test(code)) return false;
  return true;
}

function mapSubjectCells(cells: string[]): SubjectRow | null {
  const cleaned = cells.map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (cleaned.length < 2) return null;
  if (isHeaderRow(cleaned)) return null;

  let codeIdx = cleaned.findIndex((c) => looksLikeSubjectCode(c));
  if (codeIdx < 0) codeIdx = 0;
  const code = cleaned[codeIdx].toUpperCase().replace(/\s+/g, "");
  if (!looksLikeSubjectCode(code)) return null;

  const name = cleaned[codeIdx + 1];
  if (!name || name.length < 2 || looksLikeSubjectCode(name)) return null;
  if (/^\d+(\.\d+)?$/.test(name)) return null;

  let grade: string | null = null;
  let total: number | null = null;
  let ia: number | null = null;
  let ea: number | null = null;
  let credits: number | null = null;
  let resultFlag = "";

  for (let i = codeIdx + 2; i < cleaned.length; i += 1) {
    const cell = cleaned[i];
    const upper = cell.toUpperCase().replace(/\s+/g, "");
    if ((upper === "P" || upper === "F") && upper.length === 1) {
      resultFlag = upper;
      continue;
    }
    if (upper === "AB") {
      resultFlag = "X";
      continue;
    }
    const asGrade = normalizeGrade(cell);
    if (asGrade && cell.replace(/\s+/g, "").length <= 2 && !/^\d/.test(cell)) {
      grade = asGrade;
      continue;
    }
    if (["A", "X", "I", "W"].includes(upper) && upper.length <= 2 && total == null && ia == null) {
      resultFlag = upper === "A" ? "X" : upper;
      continue;
    }
    const num = parseNumber(cell);
    if (num == null) continue;
    if (
      credits == null &&
      num > 0 &&
      num <= 12 &&
      Number.isInteger(num) &&
      i === cleaned.length - 1 &&
      grade
    ) {
      credits = num;
      continue;
    }
    if (ia == null) ia = num;
    else if (ea == null) ea = num;
    else if (total == null) total = num;
  }

  if (total == null && ia != null && ea != null) total = ia + ea;
  if (!grade) grade = gradeFromTotal(total, resultFlag || "P");
  if (!VALID_GRADES.has(grade)) grade = resultFlag === "F" ? "F" : "P";

  return {
    subject_code: code,
    subject_name: name,
    credits: credits ?? guessCredits(code, name),
    grade,
    ia,
    ea,
    total,
  };
}

function extractSemesterNumber(text: string): number | null {
  const patterns = [
    /Semester\s*[:：]?\s*([1-8])\b/i,
    /Sem(?:ester)?\s*[:：]?\s*([1-8])\b/i,
    /\b([1-8])\s*(?:st|nd|rd|th)?\s*Sem(?:ester)?\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return Number(m[1]);
  }
  const roman = text.match(/Semester\s*[:：]?\s*(I{1,3}|IV|V|VI{0,3}|VIII?)\b/i)?.[1];
  if (!roman) return null;
  const map: Record<string, number> = {
    I: 1,
    II: 2,
    III: 3,
    IV: 4,
    V: 5,
    VI: 6,
    VII: 7,
    VIII: 8,
  };
  return map[roman.toUpperCase()] ?? null;
}

function splitSemesterChunks(html: string): { semester: number; chunk: string }[] {
  const matches = [...html.matchAll(/Sem(?:ester)?\s*[:：]?\s*([1-8]|I{1,3}|IV|V|VI{0,3}|VIII?)\b/gi)];
  if (!matches.length) {
    return [{ semester: extractSemesterNumber(html) ?? 0, chunk: html }];
  }
  const chunks: { semester: number; chunk: string }[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].index ?? 0;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? html.length) : html.length;
    const raw = matches[i][1];
    const asNum = Number(raw);
    const semester = Number.isFinite(asNum)
      ? asNum
      : extractSemesterNumber(`Semester : ${raw}`) ?? 0;
    chunks.push({
      semester,
      chunk: html.slice(start, end),
    });
  }
  return chunks;
}

/** Last-resort: scan plain text for CODE + name + IA EA Total [result/grade]. */
function parseSubjectsFromPlainText(html: string): SubjectRow[] {
  const text = stripTags(html.replace(/<br\s*\/?>/gi, "\n"));
  const subjects: SubjectRow[] = [];
  const seen = new Set<string>();
  const lineRe =
    /\b([A-Z]{1,5}\d{2}[A-Z0-9]{2,6}|\d{2}[A-Z]{2,4}\d{2}[A-Z0-9]{0,2})\b\s+([A-Za-z][A-Za-z0-9 ,/&().+\-]{2,80}?)\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+([A-FOSPX+]{1,2}|P|F))?/g;

  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(text)) !== null) {
    const code = match[1].toUpperCase();
    if (!looksLikeSubjectCode(code) || seen.has(code)) continue;
    const name = match[2].trim();
    const ia = Number(match[3]);
    const ea = Number(match[4]);
    const total = Number(match[5]);
    const flag = (match[6] || "P").toUpperCase();
    let grade =
      normalizeGrade(flag) && !["P", "F"].includes(flag)
        ? normalizeGrade(flag)!
        : gradeFromTotal(total, flag === "F" ? "F" : "P");
    if (!VALID_GRADES.has(grade)) grade = "P";
    seen.add(code);
    subjects.push({
      subject_code: code,
      subject_name: name,
      credits: guessCredits(code, name),
      grade,
      ia,
      ea,
      total,
    });
  }
  return subjects;
}

function collectSubjectsFromHtml(html: string): SubjectRow[] {
  let rows = parseDivTableRows(html);
  if (!rows.length) rows = parseHtmlTableRows(html);

  const subjects: SubjectRow[] = [];
  const seen = new Set<string>();
  for (const cells of rows) {
    const subject = mapSubjectCells(cells);
    if (!subject) continue;
    if (seen.has(subject.subject_code)) continue;
    seen.add(subject.subject_code);
    subjects.push(subject);
  }

  if (!subjects.length) {
    for (const subject of parseSubjectsFromPlainText(html)) {
      if (seen.has(subject.subject_code)) continue;
      seen.add(subject.subject_code);
      subjects.push(subject);
    }
  }

  return subjects;
}

function parseSgpa(chunk: string): number | null {
  const m =
    chunk.match(/S\.?\s*G\.?\s*P\.?\s*A\.?\s*[:：]?\s*([0-9]+(?:\.[0-9]+)?)/i) ||
    chunk.match(/SGPA\s*[:：]?\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function extractVtuAlert(html: string): string | null {
  const fromAlert = html.match(/alert\s*\(\s*["']([^"']+)["']/i)?.[1];
  if (fromAlert) return stripTags(fromAlert);
  const fromBold = html.match(
    /<(?:b|strong|font|span)[^>]*>\s*((?:Invalid|University Seat Number|Please check)[^<]{5,120})/i,
  )?.[1];
  return fromBold ? stripTags(fromBold) : null;
}

function parseResultHtml(html: string, usn: string, examLabel = ""): ParsedResult {
  const vtuAlert = extractVtuAlert(html);

  if (/Invalid captcha code/i.test(html) || /invalid captcha/i.test(vtuAlert ?? "")) {
    throw httpError(400, "Invalid captcha. Refresh and try again.");
  }
  if (
    /University Seat Number is not available or Invalid/i.test(html) ||
    /Seat Number is not available or Invalid/i.test(vtuAlert ?? "")
  ) {
    // Not HTTP 404 — Supabase clients often confuse that with "function missing".
    throw httpError(
      422,
      `VTU has no marksheet for ${usn} in “${examLabel || "this exam"}”. ` +
        "Confirm the same USN + exam on results.vtu.ac.in, or try another exam portal " +
        "(results may not be published for your semester yet).",
    );
  }
  if (/Please check website after 4 hour/i.test(html)) {
    throw httpError(429, "VTU temporarily blocked this server IP. Try again later.");
  }
  if (/Redirecting to VTU Results Site/i.test(html)) {
    throw httpError(409, "VTU session expired. Refresh captcha and try again.");
  }
  if (!/Sem(?:ester)?/i.test(html) && !/divTableCell/i.test(html) && !/<tr[\s>]/i.test(html)) {
    const hint = vtuAlert ? ` VTU said: “${vtuAlert}”.` : "";
    throw httpError(502, `Unexpected VTU response.${hint} Try another exam portal or refresh captcha.`);
  }

  const fullName = extractStudentName(html) || `Student ${usn}`;
  const usnFromPage =
    normalizeUsn(extractLabelValue(html, /University\s*Seat\s*Number/i) || usn) || usn;

  const collegeCode = usnFromPage.slice(0, 3);
  const branchCode = usnFromPage.slice(5, 7);
  const collegeName = extractCollegeName(html);
  const branchName = extractBranchName(html);
  const schemeLabel = extractSchemeLabel(html);

  const semesters: ParsedSemester[] = [];
  for (const { semester, chunk } of splitSemesterChunks(html)) {
    const subjects = collectSubjectsFromHtml(chunk);
    if (!subjects.length) continue;
    const resolvedSem =
      semester >= 1 && semester <= 8 ? semester : extractSemesterNumber(chunk) ?? extractSemesterNumber(html) ?? 1;
    semesters.push({
      semester: resolvedSem,
      sgpa: parseSgpa(chunk) ?? parseSgpa(html),
      subjects,
    });
  }

  // Whole-page fallback when semester slicing missed the subject table.
  if (!semesters.length) {
    const subjects = collectSubjectsFromHtml(html);
    if (subjects.length) {
      semesters.push({
        semester: extractSemesterNumber(html) ?? 1,
        sgpa: parseSgpa(html),
        subjects,
      });
    }
  }

  if (!semesters.length) {
    const cells = findClassDivInners(html, "divTableCell").map((c) => stripTags(c)).filter(Boolean);
    const tdCount = [...html.matchAll(/<td\b/gi)].length;
    const preview = cells
      .slice(0, 6)
      .map((c) => c.slice(0, 28))
      .join(" · ");
    throw httpError(
      502,
      `Could not parse subjects from the VTU marksheet` +
        ` (div cells: ${cells.length}, td: ${tdCount}` +
        (preview ? `; saw: ${preview}` : "") +
        "). Try again, pick another exam, or add the semester manually.",
    );
  }

  return {
    fullName,
    usn: usnFromPage,
    collegeCode,
    collegeName,
    branchCode,
    branchName,
    schemeLabel,
    examSession: examLabel,
    semesters,
  };
}

async function listExams(): Promise<{ exams: { id: string; label: string; path: string }[] }> {
  // Keep this fast — deep VTU scraping here blocked captcha load in the UI.
  return { exams: DEFAULT_EXAMS };
}

async function startSessionOnce(examPath: string) {
  const indexUrl = `${VTU_ORIGIN}/${examPath}/index.php`;
  const res = await vtuFetch(indexUrl);
  const html = await res.text();
  if (!res.ok) throw httpError(502, `VTU exam page returned HTTP ${res.status}.`);

  const token =
    html.match(/name=["']Token["']\s+value=["']([^"']+)["']/i)?.[1] ||
    html.match(/value=["']([^"']+)["']\s+name=["']Token["']/i)?.[1];
  if (!token) {
    throw httpError(
      502,
      `Could not find VTU session token for “${examPath}”. Try another exam portal.`,
    );
  }

  const captchaRelRaw =
    html.match(/src=["']([^"']*vtu_captcha\.php[^"']*)["']/i)?.[1] ||
    html.match(/src=["']([^"']*captcha[^"']*)["']/i)?.[1];
  if (!captchaRelRaw) throw httpError(502, "Could not find VTU captcha image.");

  const captchaRel = decodeHtmlEntities(captchaRelRaw).replace(/&amp;/g, "&");
  const captchaUrl = new URL(captchaRel, `${VTU_ORIGIN}/${examPath}/`).toString();
  const cookie = pickCookie(extractSetCookies(res));
  if (!cookie) throw httpError(502, "VTU did not issue a session cookie.");

  const captchaRes = await vtuFetch(captchaUrl, {
    headers: {
      Cookie: cookie,
      Referer: indexUrl,
      Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    },
  });
  if (!captchaRes.ok) {
    throw httpError(502, `Failed to download VTU captcha (HTTP ${captchaRes.status}).`);
  }
  const captchaBytes = new Uint8Array(await captchaRes.arrayBuffer());
  if (!captchaBytes.length) throw httpError(502, "VTU returned an empty captcha image.");
  if (!isLikelyImageBytes(captchaBytes)) {
    throw httpError(502, "VTU returned a non-image captcha response.");
  }

  const contentType = captchaRes.headers.get("content-type") || "image/png";
  const captchaCookie = pickCookie(extractSetCookies(captchaRes));
  const sessionCookie = captchaCookie ? `${cookie}; ${captchaCookie}` : cookie;

  return {
    examPath,
    token,
    jsToken: encodeJsToken(),
    sessionCookie,
    captchaMime: contentType.split(";")[0].startsWith("image/")
      ? contentType.split(";")[0]
      : "image/png",
    captchaBase64: bytesToBase64(captchaBytes),
    indexUrl,
    resultUrl: `${VTU_ORIGIN}/${examPath}/resultpage.php`,
  };
}

async function startSession(examPath: string) {
  // Cold Edge isolates + flaky VTU TLS often fail the first attempt.
  const maxAttempts = 3;
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await startSessionOnce(examPath);
    } catch (error) {
      lastError = error;
      // deno-lint-ignore no-explicit-any
      const status = Number((error as any)?.status ?? 0);
      const message = String((error as Error)?.message ?? error ?? "");
      const retryable =
        status >= 500 ||
        status === 429 ||
        /timed?\s*out|empty captcha|non-image|session cookie|failed to download|could not find/i.test(
          message,
        );
      if (!retryable || attempt >= maxAttempts) throw error;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function submitAndSave(
  // deno-lint-ignore no-explicit-any
  userClient: any,
  body: {
    usn?: string;
    examPath?: string;
    examLabel?: string;
    token?: string;
    jsToken?: string;
    sessionCookie?: string;
    captchaCode?: string;
  },
) {
  const usn = normalizeUsn(body.usn);
  if (!isValidUsn(usn)) throw httpError(400, "USN must look like 4JN25EC074.");

  const examPath = sanitizeExamPath(body.examPath);
  const token = String(body.token ?? "").trim();
  const sessionCookie = String(body.sessionCookie ?? "").trim();
  const captchaCode = String(body.captchaCode ?? "").trim();
  const jsToken = String(body.jsToken ?? "").trim() || encodeJsToken();
  const examLabel = String(body.examLabel ?? "").trim() || examPath;

  if (!token || !sessionCookie || !captchaCode) {
    throw httpError(400, "Missing captcha session fields.");
  }
  if (captchaCode.length < 4 || captchaCode.length > 8) {
    throw httpError(400, "Captcha code looks invalid.");
  }

  const indexUrl = `${VTU_ORIGIN}/${examPath}/index.php`;
  const resultUrl = `${VTU_ORIGIN}/${examPath}/resultpage.php`;
  const form = new URLSearchParams({
    js_token: jsToken,
    Token: token,
    lns: usn,
    captchacode: captchaCode,
  });

  const res = await vtuFetch(resultUrl, {
    method: "POST",
    headers: {
      Cookie: sessionCookie,
      Referer: indexUrl,
      Origin: VTU_ORIGIN,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });
  const html = await res.text();
  const parsed = parseResultHtml(html, usn, examLabel);

  // deno-lint-ignore no-explicit-any
  let last: any = null;
  for (const sem of parsed.semesters) {
    const { data, error } = await userClient.rpc("upsert_my_result_semester", {
      p_usn: parsed.usn,
      p_full_name: parsed.fullName,
      p_semester: sem.semester,
      p_subjects: sem.subjects.map((s) => ({
        subject_code: s.subject_code,
        subject_name: s.subject_name,
        credits: s.credits,
        grade: s.grade,
      })),
      p_college_code: parsed.collegeCode,
      p_college_name: parsed.collegeName,
      p_branch_code: parsed.branchCode,
      p_branch_name: parsed.branchName,
      p_scheme_label: parsed.schemeLabel,
      p_exam_session: parsed.examSession || examLabel,
    });
    if (error) throw httpError(400, error.message || "Could not save result.");
    last = data;
  }

  return {
    saved: true,
    parsed: {
      fullName: parsed.fullName,
      usn: parsed.usn,
      collegeCode: parsed.collegeCode,
      collegeName: parsed.collegeName,
      branchCode: parsed.branchCode,
      branchName: parsed.branchName,
      schemeLabel: parsed.schemeLabel,
      examSession: parsed.examSession,
      semesters: parsed.semesters.map((s) => ({
        semester: s.semester,
        sgpa: s.sgpa,
        subjectCount: s.subjects.length,
        subjects: s.subjects,
      })),
    },
    result: last,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !anonKey) {
      throw httpError(500, "Server misconfigured: missing Supabase environment variables");
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");

    // deno-lint-ignore no-explicit-any
    let body: any;
    try {
      body = await req.json();
    } catch {
      throw httpError(400, "Invalid request body");
    }

    const action = String(body?.action ?? "").trim();

    if (action === "list_exams") {
      return jsonResponse(await listExams());
    }

    if (action === "start") {
      const examPath = sanitizeExamPath(body.examPath || DEFAULT_EXAMS[0].path);
      return jsonResponse(await startSession(examPath));
    }

    if (action === "submit") {
      return jsonResponse(await submitAndSave(userClient, body));
    }

    throw httpError(400, "Unknown action. Use list_exams, start, or submit.");
  } catch (error) {
    // deno-lint-ignore no-explicit-any
    const err = error as any;
    const status = typeof err?.status === "number" ? err.status : 500;
    return jsonResponse({ error: err?.message || "Unexpected error" }, status);
  }
});
