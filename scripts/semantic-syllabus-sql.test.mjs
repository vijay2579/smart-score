import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";

// These are unit-test fixtures, NOT the user-facing paper-backtest dataset.
const ids = Array.from({ length: 8 }, (_, n) => `00000000-0000-4000-8000-${String(n + 1).padStart(12, "0")}`);
const v = JSON.stringify([1, ...Array(767).fill(0)]);
const orthogonal = JSON.stringify([0, 1, ...Array(766).fill(0)]);

test("pgvector RPC executes in isolated PostgreSQL and enforces scope/role/threshold/limits", async () => {
  const db = new PGlite({ extensions: { vector } });
  try {
    await db.exec(`CREATE EXTENSION vector;
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
      CREATE TABLE subject(id uuid PRIMARY KEY,university_id uuid,is_active boolean);
      CREATE TABLE topic(id uuid PRIMARY KEY,subject_id uuid,name varchar(150),is_active boolean);
      CREATE TABLE question(id uuid PRIMARY KEY,question_text text,content jsonb,marks smallint,question_type varchar(20),difficulty varchar(20),concept varchar(200),keywords text[],occurrence_count integer,ai_importance_score numeric,topic_id uuid,university_id uuid,is_active boolean,embedding vector(768));`);
    await db.exec(await readFile(new URL("../supabase/migrations/20261230000100_semantic_syllabus_retrieval.sql", import.meta.url), "utf8"));
    await db.query("INSERT INTO subject VALUES ($1,$2,true),($3,$2,true)", [ids[0], ids[1], ids[2]]);
    await db.query("INSERT INTO topic VALUES ($1,$2,'Memory systems',true),($3,$4,'Other subject',true)", [ids[3],ids[0],ids[4],ids[2]]);
    await db.query("INSERT INTO question(id,topic_id,university_id,is_active,embedding) VALUES ($1,$2,$3,true,$4::vector),($5,$6,$3,true,$4::vector),($7,$2,$3,false,$4::vector),($8,$2,$3,true,$9::vector)", [ids[5],ids[3],ids[1],v,ids[6],ids[4],ids[7],"00000000-0000-4000-8000-000000000009",orthogonal]);
    await db.exec("SET request.jwt.claim.role='service_role'");
    const query = "SELECT id,semantic_similarity FROM public.match_syllabus_questions($1,$2,$3::vector,$4,$5)";
    const result = await db.query(query, [ids[0],ids[1],v,0.70,200]);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].id, ids[5]);
    assert.equal(result.rows[0].semantic_similarity, 1);
    assert.equal((await db.query(query, [ids[0],ids[2],v,0.70,200])).rows.length, 0);
    assert.equal((await db.query(query, [ids[0],ids[1],v,0.70,0])).rows.length, 0);
    assert.equal((await db.query(query, [ids[0],ids[1],v,-1,200])).rows.length, 0);
    assert.equal((await db.query(query, [ids[0],ids[1],JSON.stringify(Array(768).fill(0)),0.70,200])).rows.length, 0);
    await db.exec("SET request.jwt.claim.role='authenticated'");
    assert.equal((await db.query(query, [ids[0],ids[1],v,0.70,200])).rows.length, 0);
  } finally { await db.close(); }
});
