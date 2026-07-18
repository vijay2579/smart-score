import { useEffect, useMemo, useState } from "react";
import { supabase } from "../utils/supabase";

export default function useQuestionSolutions(questions = []) {
  const [solutionsById, setSolutionsById] = useState({});
  const questionIdsKey = useMemo(
    () => questions.map((question) => question.id).filter(Boolean).join(","),
    [questions],
  );

  useEffect(() => {
    if (!questionIdsKey) {
      setSolutionsById((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return undefined;
    }

    let cancelled = false;
    const ids = questionIdsKey.split(",");

    supabase
      .from("question_solution")
      .select("question_id, solution_text")
      .in("question_id", ids)
      .then(({ data }) => {
        if (cancelled) return;
        const map = {};
        for (const row of data ?? []) {
          if (row.solution_text) map[row.question_id] = row.solution_text;
        }
        setSolutionsById(map);
      });

    return () => {
      cancelled = true;
    };
  }, [questionIdsKey]);

  return solutionsById;
}
