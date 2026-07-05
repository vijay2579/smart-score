import { useEffect, useState } from "react";
import { supabase } from "../utils/supabase";

export default function useQuestionSolutions(questions = []) {
  const [solutionsById, setSolutionsById] = useState({});

  useEffect(() => {
    if (!questions.length) {
      setSolutionsById({});
      return undefined;
    }

    let cancelled = false;
    const ids = questions.map((question) => question.id).filter(Boolean);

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
  }, [questions]);

  return solutionsById;
}
