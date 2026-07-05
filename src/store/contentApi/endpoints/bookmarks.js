import { supabase } from "../../../utils/supabase";

export function buildBookmarkEndpoints(builder) {
  return {
    // ── Bookmarks ─────────────────────────────────────────────────
    getBookmarks: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("user_bookmark")
          .select(
            `id, note, created_at,
             question:question_id (
               id, question_text, content, marks, difficulty, question_type, occurrence_count,
               topic:topic_id ( id, name, subject:subject_id ( id, canonical_name, full_name ) )
             )`,
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false });

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: ["Bookmark"],
    }),

    addBookmark: builder.mutation({
      async queryFn({ userId, questionId, note }) {
        const { data, error } = await supabase
          .from("user_bookmark")
          .insert({ user_id: userId, question_id: questionId, note: note ?? null })
          .select()
          .single();

        if (error) return { error };
        return { data };
      },
      invalidatesTags: ["Bookmark"],
    }),

    removeBookmark: builder.mutation({
      async queryFn({ userId, questionId }) {
        const { error } = await supabase
          .from("user_bookmark")
          .delete()
          .eq("user_id", userId)
          .eq("question_id", questionId);

        if (error) return { error };
        return { data: true };
      },
      invalidatesTags: ["Bookmark"],
    }),
  };
}
