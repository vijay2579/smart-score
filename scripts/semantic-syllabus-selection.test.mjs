import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSyllabusSelection } from './lib/load-syllabus-selection.mjs';
import { mergeSyllabusCandidates } from '../supabase/functions/_shared/semantic-syllabus.ts';

const after = await loadSyllabusSelection(new URL('../supabase/functions/syllabus-search/index.ts', import.meta.url));
const baselinePath = process.env.SYLLABUS_BASELINE_PATH || new URL('./fixtures/syllabus-search-before.ts', import.meta.url);
const before = await loadSyllabusSelection(baselinePath);
const rows = Array.from({length: 50}, (_, n) => ({
  id: `q${n}`, topic_id: `t${Math.floor(n / 10) + 1}`, topic_name: `Topic ${Math.floor(n / 10) + 1}`,
  question_text: `Exercise task${n} method${n}`, marks: 10,
  occurrence_count: 1, keywords: [],
}));
const moduleMap = new Map(Array.from({length: 5}, (_, n) => [`t${n+1}`, n+1]));

test('actual before/after selection is identical without semantic evidence and keeps 40/8 caps', () => {
  const a = before.selectDistinctMatchedQuestions(rows, [], new Set(), moduleMap);
  const b = after.selectDistinctMatchedQuestions(mergeSyllabusCandidates(rows, []), [], new Set(), moduleMap);
  assert.deepEqual(Array.from(a, q => q.id), Array.from(b, q => q.id));
  assert.equal(b.length, 40);
  for (let module=1; module<=5; module++) assert.equal(b.filter(q=>moduleMap.get(q.topic_id)===module).length, 8);
});

test('actual selector admits a semantic-only candidate with zero keyword overlap', () => {
  const q = {id:'semantic-only', question_text:'Explain channel framing and error recovery', topic_id:'network', topic_name:'Framing', marks:10, keywords:[], semantic_similarity:0.88};
  const score = after.scoreQuestionRelevance(q, ['DLL'], new Set());
  assert.ok(score > 0);
  assert.equal(before.scoreQuestionRelevance(q, ['DLL'], new Set()), 0);
  const selected = after.selectDistinctMatchedQuestions(mergeSyllabusCandidates([], [q]), ['DLL'], new Set(), new Map([['network',1]]));
  assert.equal(selected.length, 1);
  assert.equal(selected[0].id, q.id);
  assert.equal(selected[0].retrieval_source, 'semantic');
});

test('actual selector groups identical wording without turning two records into two questions', () => {
  const original={id:'a', question_text:'Explain processor clock performance', topic_id:'cpu', topic_name:'CPU', marks:10, occurrence_count:1};
  const duplicate={...original,id:'b',occurrence_count:2};
  const result=after.selectDistinctMatchedQuestions([original,duplicate], ['processor clock'],new Set(),new Map([['cpu',3]]));
  assert.equal(result.length,1);
  assert.equal(result[0].id,'b');
  assert.equal(result[0].mergedQuestionCount,2);
});
