import { supabase } from "../../../utils/supabase";
import { normalizePaywallSettings, validatePaywallSettings } from "../../../lib/paywallSettings";
import { normalizeSecuritySettings, validateSecuritySettings } from "../../../lib/securitySettings";

export function buildSettingsEndpoints(builder) {
  return {
    getPaywallSettings: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("paywall_settings")
          .select(
            "payments_enabled, free_question_limit, free_topics_count, free_keywords_count, free_questions_per_section, free_papers_count",
          )
          .eq("id", 1)
          .maybeSingle();

        if (error) return { error };
        return { data: normalizePaywallSettings(data) };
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
