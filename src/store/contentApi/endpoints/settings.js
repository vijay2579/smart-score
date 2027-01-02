import { supabase } from "../../../utils/supabase";
import { normalizePaywallSettings, validatePaywallSettings } from "../../../lib/paywallSettings";
import { normalizeSecuritySettings, validateSecuritySettings } from "../../../lib/securitySettings";
import { publicEdgeRequest } from "../../../utils/publicEdgeRequest";
import {
  normalizePageAccessResponse,
  validatePageAccessSettings,
} from "./pageAccessValidation";
import { studentPageRead } from "../../../utils/studentPageRead";
import { normalizeSyllabusReportSettings } from "../../../lib/syllabusReportAccess";

const PUBLIC_PAYWALL_FIELDS = [
  "payments_enabled",
  "free_question_limit",
  "free_topics_count",
  "free_keywords_count",
  "free_questions_per_section",
  "free_papers_count",
  "donation_button_enabled",
];

function normalizePublicPaywallResponse(payload) {
  const raw = payload?.data;
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || PUBLIC_PAYWALL_FIELDS.some((field) => !Object.hasOwn(raw, field))) return null;
  const donationQrUrl = typeof raw.donation_qr_path === "string" && raw.donation_qr_path.trim()
    ? supabase.storage.from("donation-qr").getPublicUrl(raw.donation_qr_path).data.publicUrl
    : null;
  return { ...normalizePaywallSettings(raw), donationQrUrl };
}

export function buildSettingsEndpoints(builder) {
  return {
    getSyllabusReportSettings: builder.query({
      async queryFn(_arg, api) {
        const result = await studentPageRead(
          { action: "syllabusReportSettings" },
          api.signal,
        );
        if (result.error) return result;
        const data = normalizeSyllabusReportSettings(result.data);
        if (!data) {
          return {
            error: {
              status: "CUSTOM_ERROR",
              message: "The syllabus report access policy returned an invalid response.",
            },
          };
        }
        return { data };
      },
      providesTags: [{ type: "SyllabusReportAccess", id: "POLICY" }],
      keepUnusedDataFor: 30,
    }),

    saveSyllabusReportAccess: builder.mutation({
      async queryFn({ signinRequired }) {
        if (typeof signinRequired !== "boolean") {
          return { error: { message: "Choose a valid syllabus report access setting." } };
        }
        const { error } = await supabase.rpc("save_syllabus_report_access", {
          p_signin_required: signinRequired,
        });
        if (error) return { error };
        return { data: { signinRequired } };
      },
      invalidatesTags: [{ type: "SyllabusReportAccess", id: "POLICY" }],
    }),

    getPageAccessSettings: builder.query({
      async queryFn(_arg, api) {
        const result = await publicEdgeRequest("student-page-data", { action: "access" }, { signal: api.signal });
        if (result.error) return result;
        const data = normalizePageAccessResponse(result.data);
        if (!data) {
          return { error: { status: "CUSTOM_ERROR", error: "The page access policy returned an invalid response." } };
        }
        return { data };
      },
      providesTags: [{ type: "PageAccess", id: "POLICY" }],
      keepUnusedDataFor: 30,
    }),

    savePageAccessSettings: builder.mutation({
      async queryFn(payload) {
        const validation = validatePageAccessSettings(payload);
        if (!validation.ok) return { error: { message: validation.message } };

        const { error } = await supabase.rpc("save_student_page_access", {
          p_settings: validation.value,
        });
        if (error) return { error };
        return { data: validation.value };
      },
      invalidatesTags: [{ type: "PageAccess", id: "POLICY" }],
    }),

    getPublicPaywallSettings: builder.query({
      async queryFn(_arg, api) {
        const result = await publicEdgeRequest(
          "student-page-data",
          { action: "publicSettings" },
          { signal: api.signal },
        );
        if (result.error) return result;
        const data = normalizePublicPaywallResponse(result.data);
        if (!data) {
          return { error: { status: "CUSTOM_ERROR", error: "The public settings returned an invalid response." } };
        }
        return { data };
      },
      providesTags: [{ type: "PaywallSettings", id: "PUBLIC_CONFIG" }],
      keepUnusedDataFor: 60,
    }),

    getPaywallSettings: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("paywall_settings")
          .select(
            "payments_enabled, free_question_limit, free_topics_count, free_keywords_count, free_questions_per_section, free_papers_count, donation_qr_path, donation_button_enabled",
          )
          .eq("id", 1)
          .maybeSingle();

        if (error) return { error };
        const donationQrUrl = data?.donation_qr_path
          ? supabase.storage.from("donation-qr").getPublicUrl(data.donation_qr_path).data.publicUrl
          : null;
        return { data: { ...normalizePaywallSettings(data), donationQrUrl } };
      },
      providesTags: [{ type: "PaywallSettings", id: "CONFIG" }],
    }),

    savePaywallSettings: builder.mutation({
      async queryFn(payload) {
        const validation = validatePaywallSettings(payload);
        if (!validation.ok) {
          return { error: { message: validation.message } };
        }

        const { error } = await supabase.from("paywall_settings").upsert(
          {
            id: 1,
            payments_enabled: Boolean(payload.paymentsEnabled),
            free_question_limit: Number(payload.freeQuestionLimit),
            free_topics_count: Number(payload.freeTopicsCount),
            free_keywords_count: Number(payload.freeKeywordsCount),
            free_questions_per_section: Number(payload.freeQuestionsPerSection),
            free_papers_count: Number(payload.freePapersCount),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );

        if (error) return { error };
        return {
          data: {
            paymentsEnabled: Boolean(payload.paymentsEnabled),
            freeQuestionLimit: Number(payload.freeQuestionLimit),
            freeTopicsCount: Number(payload.freeTopicsCount),
            freeKeywordsCount: Number(payload.freeKeywordsCount),
            freeQuestionsPerSection: Number(payload.freeQuestionsPerSection),
            freePapersCount: Number(payload.freePapersCount),
          },
        };
      },
      invalidatesTags: [{ type: "PaywallSettings", id: "CONFIG" }],
    }),

    saveDonationButtonEnabled: builder.mutation({
      async queryFn(enabled) {
        const { error } = await supabase.from("paywall_settings").upsert(
          {
            id: 1,
            donation_button_enabled: Boolean(enabled),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );

        if (error) return { error };
        return { data: { donationButtonEnabled: Boolean(enabled) } };
      },
      invalidatesTags: [{ type: "PaywallSettings", id: "CONFIG" }],
    }),

    saveDonationQrCode: builder.mutation({
      async queryFn({ file, remove = false }) {
        try {
          const allowedTypes = new Map([
            ["image/png", { ext: "png", contentType: "image/png" }],
            ["image/jpeg", { ext: "jpg", contentType: "image/jpeg" }],
            ["image/jpg", { ext: "jpg", contentType: "image/jpeg" }],
            ["image/webp", { ext: "webp", contentType: "image/webp" }],
          ]);
          const extToMeta = new Map([
            ["png", { ext: "png", contentType: "image/png" }],
            ["jpg", { ext: "jpg", contentType: "image/jpeg" }],
            ["jpeg", { ext: "jpg", contentType: "image/jpeg" }],
            ["webp", { ext: "webp", contentType: "image/webp" }],
          ]);
          let meta = null;
          if (!remove && file) {
            const rawType = String(file.type || "").toLowerCase().trim();
            meta = allowedTypes.get(rawType) ?? null;
            if (!meta) {
              const extMatch = String(file.name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
              meta = extToMeta.get(extMatch?.[1] || "") ?? null;
            }
          }
          if (!remove && !meta) {
            return { error: { status: "CUSTOM_ERROR", message: "Choose a PNG, JPEG, or WebP QR-code image." } };
          }
          if (!remove && file.size > 5 * 1024 * 1024) {
            return { error: { status: "CUSTOM_ERROR", message: "The QR-code image must be 5 MB or smaller." } };
          }

          const { data: current, error: currentError } = await supabase
            .from("paywall_settings")
            .select("donation_qr_path")
            .eq("id", 1)
            .maybeSingle();
          if (currentError) {
            return { error: { status: "CUSTOM_ERROR", message: currentError.message || "Could not read donation QR settings." } };
          }

          const previousPath = current?.donation_qr_path ?? null;
          let nextPath = null;
          if (!remove) {
            const randomId =
              typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            nextPath = `qr/${randomId}.${meta.ext}`;
            const { error: uploadError } = await supabase.storage.from("donation-qr").upload(nextPath, file, {
              cacheControl: "3600",
              contentType: meta.contentType,
              upsert: false,
            });
            if (uploadError) {
              return { error: { status: "CUSTOM_ERROR", message: uploadError.message || "Could not upload QR image." } };
            }
          }

          const { error: saveError } = await supabase.from("paywall_settings").upsert(
            { id: 1, donation_qr_path: nextPath, updated_at: new Date().toISOString() },
            { onConflict: "id" },
          );
          if (saveError) {
            if (nextPath) {
              const { error: cleanupError } = await supabase.storage.from("donation-qr").remove([nextPath]);
              if (cleanupError) console.error("Could not clean up an unlinked donation QR upload", cleanupError);
            }
            return { error: { status: "CUSTOM_ERROR", message: saveError.message || "Could not save donation QR path." } };
          }

          if (previousPath && previousPath !== nextPath) {
            const { error: cleanupError } = await supabase.storage.from("donation-qr").remove([previousPath]);
            if (cleanupError) console.error("Donation QR was updated, but the previous image could not be removed", cleanupError);
          }

          const donationQrUrl = nextPath
            ? supabase.storage.from("donation-qr").getPublicUrl(nextPath).data.publicUrl
            : null;
          return { data: { donationQrUrl } };
        } catch (err) {
          return { error: { status: "CUSTOM_ERROR", message: err?.message || "Unexpected error while uploading QR code." } };
        }
      },
      invalidatesTags: [{ type: "PaywallSettings", id: "CONFIG" }],
    }),

    getPaperContributionSettings: builder.query({
      async queryFn() {
        const { data, error } = await supabase.from("paper_contribution_settings")
          .select("enabled,credits_per_paper,updated_at")
          .eq("id", 1)
          .maybeSingle();
        if (error) return { error };
        return {
          data: {
            enabled: Boolean(data?.enabled),
            creditsPerPaper: Number(data?.credits_per_paper ?? 1),
            updatedAt: data?.updated_at ?? null,
          },
        };
      },
      providesTags: [{ type: "PaperContribution", id: "SETTINGS" }],
    }),

    savePaperContributionSettings: builder.mutation({
      async queryFn({ enabled, creditsPerPaper }) {
        const reward = Number(creditsPerPaper);
        if (![1, 2].includes(reward)) return { error: { message: "Choose a reward of 1 or 2 credits per accepted paper." } };
        const { error } = await supabase.from("paper_contribution_settings").upsert({
          id: 1,
          enabled: Boolean(enabled),
          credits_per_paper: reward,
          updated_at: new Date().toISOString(),
        }, { onConflict: "id" });
        if (error) return { error };
        return { data: { enabled: Boolean(enabled), creditsPerPaper: reward } };
      },
      invalidatesTags: [{ type: "PaperContribution", id: "SETTINGS" }],
    }),

    getReportShareSettings: builder.query({
      async queryFn() {
        const { data, error } = await supabase.from("report_share_settings")
          .select("enabled,updated_at")
          .eq("id", 1)
          .maybeSingle();
        if (error) return { error };
        // Default on when the row is missing.
        return { data: { enabled: data ? Boolean(data.enabled) : true, updatedAt: data?.updated_at ?? null } };
      },
      providesTags: [{ type: "ReportShareSettings", id: "CONFIG" }],
    }),

    saveReportShareSettings: builder.mutation({
      async queryFn({ enabled }) {
        const { error } = await supabase.from("report_share_settings").upsert({
          id: 1,
          enabled: Boolean(enabled),
          updated_at: new Date().toISOString(),
        }, { onConflict: "id" });
        if (error) return { error };
        return { data: { enabled: Boolean(enabled) } };
      },
      invalidatesTags: [{ type: "ReportShareSettings", id: "CONFIG" }],
    }),

    getSecuritySettings: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("security_settings")
          .select("max_registered_devices")
          .eq("id", 1)
          .maybeSingle();

        if (error) return { error };
        return { data: normalizeSecuritySettings(data) };
      },
      providesTags: [{ type: "SecuritySettings", id: "CONFIG" }],
    }),

    saveSecuritySettings: builder.mutation({
      async queryFn(payload) {
        const validation = validateSecuritySettings(payload);
        if (!validation.ok) {
          return { error: { message: validation.message } };
        }

        const { error } = await supabase.from("security_settings").upsert(
          {
            id: 1,
            max_registered_devices: Number(payload.maxRegisteredDevices),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );

        if (error) return { error };
        return {
          data: {
            maxRegisteredDevices: Number(payload.maxRegisteredDevices),
          },
        };
      },
      invalidatesTags: [{ type: "SecuritySettings", id: "CONFIG" }],
    }),
  };
}
