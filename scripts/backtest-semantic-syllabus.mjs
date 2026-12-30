import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { loadSyllabusSelection } from './lib/load-syllabus-selection.mjs';
import { buildSyllabusEmbeddingQueries, embedSyllabusQueries, retrieveSemanticSyllabusQuestions, mergeSyllabusCandidates, SYLLABUS_EMBEDDING_MODEL } from '../supabase/functions/_shared/semantic-syllabus.ts';

const root = process.env.SYLLABUS_BACKTEST_DIR || '/home/ubuntu/smartscore_backtest';
const load = async name => JSON.parse(await readFile(path.join(root, name), 'utf8'));
const plan = await load('evaluation-plan.json');
const papers = await load('papers.json');
const questions = await load('questions.json');
const appearances = await load('appearances.json');
const topics = await load('topics.json');
assert.equal(plan.projectId, 'oxzejyvnegziudlolxow');
assert.ok(papers.length >= 6);
assert.equal(new Set(papers.map(p => p.file_hash)).size, papers.length);
const targetPaper = papers.find(p => p.id === plan.targetId);
assert.ok(targetPaper);
const priorPapers = papers.filter(p => p.id !== plan.targetId);
// All seven papers here are from an older year, so ambiguous within-year sort keys are irrelevant.
assert.ok(priorPapers.every(p => p.year < targetPaper.year));
const priorPaperIds = new Set(priorPapers.map(p => p.id));
const priorFrequency = new Map();
for (const a of appearances) if (priorPaperIds.has(a.question_paper_id)) {
  const ids = priorFrequency.get(a.question_id) || new Set();
  ids.add(a.question_paper_id); priorFrequency.set(a.question_id, ids);
}
const bank = questions.filter(q => priorFrequency.has(q.id)).map(q => ({...q, occurrence_count: priorFrequency.get(q.id).size}));
bank.sort((a,b) => b.occurrence_count-a.occurrence_count || a.id.localeCompare(b.id));
const target = appearances.filter(a => a.question_paper_id === plan.targetId);
assert.equal(target.length,24);
const before = await loadSyllabusSelection(plan.baselinePath);
const after = await loadSyllabusSelection(new URL('../supabase/functions/syllabus-search/index.ts',import.meta.url));
const terms = Array.from(before.cleanTerms(plan.searchTerms));
const topicIds = new Set(topics.filter(t=>before.anyTermOverlaps(t.name,terms)).map(t=>t.id));
const moduleByTopic = new Map(topics.map(t=>[t.id, Number(t.unit_number)||0]));
const lexicalBank = bank.slice(0,800);
const lexical = lexicalBank.filter(q => topicIds.has(q.topic_id) || terms.some(term => before.anyTermOverlaps(term,q.keywords||[]) || (q.concept && before.termsOverlap(term,q.concept)) || String(q.question_text||'').toLowerCase().replace(/\s+/g,' ').trim().includes(term.toLowerCase().replace(/\s+/g,' ').trim())));
const topups = new Map();
for(const q of lexicalBank) { const module=moduleByTopic.get(q.topic_id)||0; const list=topups.get(module)||[]; list.push(q); topups.set(module,list); }
for(const list of topups.values()) list.sort((a,b)=>b.occurrence_count-a.occurrence_count || (Number(b.marks)||0)-(Number(a.marks)||0));
function select(domain,candidates) {
  const ranked=candidates.map(q=>({q,score:domain.scoreQuestionRelevance(q,terms,topicIds)})).sort((a,b)=>b.score-a.score || (Number(b.q.marks)||0)-(Number(a.q.marks)||0) || b.q.occurrence_count-a.q.occurrence_count || (Number(b.q.ai_importance_score)||0)-(Number(a.q.ai_importance_score)||0)).slice(0,200).map(x=>x.q);
  const result=Array.from(domain.selectDistinctMatchedQuestions(ranked,terms,topicIds,moduleByTopic,topups));
  assert.ok(result.length<=40);
  for(const module of new Set(result.map(q=>moduleByTopic.get(q.topic_id)||0))) assert.ok(result.filter(q=>(moduleByTopic.get(q.topic_id)||0)===module).length<=8);
  assert.ok(result.every(q=>priorFrequency.has(q.id)));
  return result;
}
const db = new PGlite({extensions:{vector}});
try {
  // This schema exists only in local memory. Nothing is applied to Supabase.
  await db.exec(`CREATE EXTENSION vector;
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
    CREATE TABLE subject(id uuid PRIMARY KEY,university_id uuid,is_active boolean);
    CREATE TABLE topic(id uuid PRIMARY KEY,subject_id uuid,name varchar(150),is_active boolean);
    CREATE TABLE question(id uuid PRIMARY KEY,question_text text,content jsonb,marks smallint,question_type varchar(20),difficulty varchar(20),concept varchar(200),keywords text[],occurrence_count integer,ai_importance_score numeric,topic_id uuid,university_id uuid,is_active boolean,embedding vector(768));`);
  await db.query('INSERT INTO subject VALUES ($1,$2,true)',[plan.subjectId,plan.universityId]);
  for(const t of topics) await db.query('INSERT INTO topic VALUES ($1,$2,$3,true)',[t.id,plan.subjectId,t.name]);
  for(const q of questions) await db.query('INSERT INTO question VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::vector)',[q.id,q.question_text,JSON.stringify(q.content),q.marks,q.question_type,q.difficulty,q.concept,q.keywords,priorFrequency.get(q.id)?.size||0,q.ai_importance_score,q.topic_id,q.university_id,priorFrequency.has(q.id),q.embedding]);
  await db.exec(await readFile(new URL('../supabase/migrations/20261230000100_semantic_syllabus_retrieval.sql',import.meta.url),'utf8'));
  await db.exec("SET request.jwt.claim.role='service_role'");
  const metrics=async shortlist => {
    const ids=shortlist.map(q=>q.id);
    const matches=[];
    for(const a of target) {
      // Reproduce the existing matcher: canonical ID, normalized canonical wording, or cosine >=0.93.
      const r=await db.query(`SELECT q.marks, ARRAY(SELECT p.id FROM question p WHERE p.id=ANY($1::uuid[]) AND (p.id=q.id OR (lower(trim(regexp_replace(coalesce(p.question_text,''),'\\s+',' ','g')))<>'' AND lower(trim(regexp_replace(coalesce(p.question_text,''),'\\s+',' ','g')))=lower(trim(regexp_replace(coalesce(q.question_text,''),'\\s+',' ','g')))) OR (1-(p.embedding <=> q.embedding)) >= $3) ORDER BY p.id LIMIT 160) AS match_ids FROM question q WHERE q.id=$2 LIMIT 1`,[ids,a.question_id,plan.questionMatchCosineThreshold]);
      assert.equal(r.rows.length,1);
      matches.push({appearanceId:a.appearance_id,questionId:a.question_id,questionNumber:a.question_number,targetText:a.question_text,marks:Number(r.rows[0].marks)||0,matchIds:r.rows[0].match_ids});
    }
    return {shortlisted:shortlist.length,questionHits:matches.filter(m=>m.matchIds.length).length,matchedMarks:matches.filter(m=>m.matchIds.length).reduce((s,m)=>s+m.marks,0),targetQuestions:target.length,targetMarks:matches.reduce((s,m)=>s+m.marks,0),perModule:Object.fromEntries([...new Set(shortlist.map(q=>moduleByTopic.get(q.topic_id)||0))].map(m=>[m,shortlist.filter(q=>(moduleByTopic.get(q.topic_id)||0)===m).length])),matches};
  };
  const baseline=select(before,lexical);
  const result={generatedAt:new Date().toISOString(),plan,uniquePapers:papers.length,priorPapers:priorPapers.length,priorBankQuestions:bank.length,lexicalCandidates:lexical.length,before:await metrics(baseline),beforeQuestions:baseline,allPriorBankCeiling:await metrics(bank),after:{status:'pending-compatible-Gemini-query-embeddings'},previousPaperPredictor:plan.previousPaperPredictor};
  if(!process.argv.includes('--baseline-only')) {
    const syllabusText=plan.modules.join('\n\n');
    const queries=buildSyllabusEmbeddingQueries(syllabusText,plan.subjectName);
    const queryHash=createHash('sha256').update(JSON.stringify({model:SYLLABUS_EMBEDDING_MODEL,queries})).digest('hex');
    const cachePath=path.join(root,'query-embeddings.json');
    let cache;
    try {cache=JSON.parse(await readFile(cachePath,'utf8'));} catch {cache=null;}
    let embeddings;
    if(cache?.queryHash===queryHash) embeddings=cache.embeddings;
    else {
      const key=process.env.GEMINI_API_KEY;
      if(!key) throw new Error('Compatible GEMINI_API_KEY is required; use --baseline-only until protected input is supplied.');
      console.log('Generating five syllabus-query embeddings with the existing Gemini model.');
      embeddings=await embedSyllabusQueries(key,queries);
      await writeFile(cachePath,JSON.stringify({model:SYLLABUS_EMBEDDING_MODEL,dimensions:768,queryHash,queries,embeddings},null,2)+'\n');
    }
    const rpc={rpc:async(name,p)=>{
      assert.equal(name,'match_syllabus_questions');
      const r=await db.query('SELECT * FROM public.match_syllabus_questions($1,$2,$3::vector,$4,$5) LIMIT 200',[p.p_subject_id,p.p_university_id,p.p_query_embedding,p.p_min_similarity,p.p_limit]);
      return {data:r.rows,error:null};
    }};
    const retrieval=await retrieveSemanticSyllabusQuestions(rpc,'not-used-for-cached-query-vectors',plan.subjectId,plan.universityId,syllabusText,plan.subjectName,async()=>embeddings);
    assert.equal(retrieval.info.mode,'hybrid','Real semantic evaluation must not silently use fallback');
    const semantic=retrieval.questions.map(q=>({...q,unit_number:moduleByTopic.get(q.topic_id),occurrence_count:priorFrequency.get(q.id)?.size||0}));
    const shortlisted=select(after,mergeSyllabusCandidates(lexical,semantic));
    const baselineIds=new Set(baseline.map(q=>q.id));
    const lexicalIds=new Set(lexical.map(q=>q.id));
    result.after={status:'completed-local-pgvector-retrieval',...await metrics(shortlisted),retrieval:retrieval.info,semanticOnlyCandidates:semantic.filter(q=>!lexicalIds.has(q.id)).length};
    result.afterQuestions=shortlisted;
    result.newSelectedQuestions=shortlisted.filter(q=>!baselineIds.has(q.id));
    result.semanticOnlyQuestions=semantic.filter(q=>!lexicalIds.has(q.id));
  }
  const name=process.argv.includes('--baseline-only')?'baseline-results.json':'comparison-results.json';
  await writeFile(path.join(root,name),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({uniquePapers:result.uniquePapers,priorPapers:result.priorPapers,priorBankQuestions:result.priorBankQuestions,lexicalCandidates:result.lexicalCandidates,before:{shortlisted:result.before.shortlisted,hits:result.before.questionHits,marks:result.before.matchedMarks,totalMarks:result.before.targetMarks},allPriorBankCeiling:{hits:result.allPriorBankCeiling.questionHits,marks:result.allPriorBankCeiling.matchedMarks},after:result.after.status,output:path.join(root,name)},null,2));
} finally {await db.close();}
