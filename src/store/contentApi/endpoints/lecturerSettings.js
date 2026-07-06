import { supabase } from "../../../utils/supabase";
import { lecturerDbErrorMessage } from "../../../lib/lecturer/dbErrors";
import {
  lecturerSettingsToRow,
  normalizeLecturerSettings,
  validateLecturerSettings,
} from "../../../lib/lecturerSettings";

export function buildLecturerSettingsEndpoints(builder) {
  return {
    getLecturerSettings: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("lecturer_settings")
          .select("*")
          .eq("id", 1)
          .maybeSingle();

        if (error) return { error: { message: lecturerDbErrorMessage(error) } };
        return { data: normalizeLecturerSettings(data) };
      },
      providesTags: [{ type: "LecturerSettings", id: "CONFIG" }],
    }),

    saveLecturerSettings: builder.mutation({
      async queryFn(payload) {
        const validation = validateLecturerSettings(payload);
        if (!validation.ok) {
          return { error: { message: validation.message } };
        }

        const { error } = await supabase
          .from("lecturer_settings")
          .upsert(lecturerSettingsToRow(payload), { onConflict: "id" });

        if (error) return { error: { message: lecturerDbErrorMessage(error) } };
        return { data: normalizeLecturerSettings(lecturerSettingsToRow(payload)) };
      },
      invalidatesTags: [{ type: "LecturerSettings", id: "CONFIG" }],
    }),
  };
}
