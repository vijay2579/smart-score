import { supabase } from "../../../utils/supabase";
import { normalizePaywallSettings } from "../../../lib/paywallSettings";
import { normalizeSecuritySettings } from "../../../lib/securitySettings";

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
  };
}
