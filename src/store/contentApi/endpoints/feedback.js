import { supabase } from "../../../utils/supabase";

const FEEDBACK_CATEGORIES = new Set(["suggestion", "complaint", "other"]);

function isUniqueViolation(error) {
  return error?.code === "23505";
}

export function buildFeedbackEndpoints(builder) {
  return {
    getMyAppRating: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: null };

        const { data, error } = await supabase
          .from("user_app_rating")
          .select("user_id, rating, created_at")
          .eq("user_id", userId)
          .maybeSingle();

        if (error) return { error };
        return { data: data ?? null };
      },
      providesTags: ["AppRating"],
    }),

    submitAppRating: builder.mutation({
      async queryFn({ userId, rating }) {
        if (!userId) return { error: { message: "Not signed in." } };

        const value = Number(rating);
        if (!Number.isInteger(value) || value < 1 || value > 5) {
          return { error: { message: "Please choose a rating from 1 to 5 stars." } };
        }

        const { data, error } = await supabase
          .from("user_app_rating")
          .insert({ user_id: userId, rating: value })
          .select("user_id, rating, created_at")
          .single();

        if (error) {
          if (isUniqueViolation(error)) {
            return { error: { message: "You have already rated Smart Score. Thank you!" } };
          }
          return { error };
        }

        return { data };
      },
      invalidatesTags: ["AppRating", "AdminFeedback"],
    }),

    getMyFeedback: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("user_feedback")
          .select("id, category, message, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(20);

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: ["UserFeedback"],
    }),

    submitFeedback: builder.mutation({
      async queryFn({ userId, category, message }) {
        if (!userId) return { error: { message: "Not signed in." } };

        const trimmed = message?.trim() ?? "";
        if (!FEEDBACK_CATEGORIES.has(category)) {
          return { error: { message: "Please choose a feedback type." } };
        }
        if (trimmed.length < 10) {
          return { error: { message: "Please write at least 10 characters." } };
        }

        const { data, error } = await supabase
          .from("user_feedback")
          .insert({ user_id: userId, category, message: trimmed })
          .select("id, category, message, created_at")
          .single();

        if (error) return { error };
        return { data };
      },
      invalidatesTags: ["UserFeedback", "AdminFeedback"],
    }),
  };
}
