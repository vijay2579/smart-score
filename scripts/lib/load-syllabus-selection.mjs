import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import {
  hybridSyllabusRelevance, expandSyllabusEquivalents,
} from "../../supabase/functions/_shared/semantic-syllabus.ts";

export async function loadSyllabusSelection(path) {
  let source = await readFile(path, "utf8");
  // Load actual domain functions only; exclude network imports and Deno HTTP handler.
  source = source.split("Deno.serve(")[0].replace(/^import[\s\S]*?from\s+["'][^"']+["'];\s*/gm, "");
  source = stripTypeScriptTypes(source);
  const context = vm.createContext({
    Deno: { env: { get: () => undefined } },
    hybridSyllabusRelevance, expandSyllabusEquivalents,
    console, Map, Set,
  });
  vm.runInContext(`${source}\n globalThis.domain = { cleanTerms, termsOverlap, anyTermOverlaps, scoreQuestionRelevance, selectDistinctMatchedQuestions };`, context);
  return context.domain;
}
