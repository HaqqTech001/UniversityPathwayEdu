import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

const [revisionSql, submissionSql, studentRoute, studentUi, authApi] = await Promise.all([
  read('../migrations/20261222_cbt_attempt_save_revisions.sql'),
  read('../migrations/20261223_cbt_submission_revision_guard.sql'),
  read('../src/student-portal.js'),
  read('../../web/src/portal/InstitutionalAssessments.tsx'),
  read('../../web/src/lib/upecAuthApi.ts'),
]);

test('scheduled exam autosave serializes writes and rejects stale revisions', () => {
  assert.match(revisionSql, /for update/i);
  assert.match(revisionSql, /p_save_revision\s*<=\s*coalesce\(v_attempt\.save_revision,0\)/i);
  assert.match(revisionSql, /save_revision\s*=\s*v_revision/i);
});

test('autosave validates question positions up to the supported 500-question paper limit', () => {
  assert.match(revisionSql, /p_current_question_index\s*>\s*500/i);
  assert.match(studentRoute, /currentQuestionIndex>500/);
  assert.match(studentRoute, /order\('position'\)\.limit\(500\)/);
});

test('both internal and provider-backed submissions require the latest save revision', () => {
  assert.match(submissionSql, /upec_submit_assessment\([\s\S]*p_save_revision bigint/i);
  assert.match(submissionSql, /upec_submit_external_cbt_assessment\([\s\S]*p_save_revision bigint/i);
  assert.equal((submissionSql.match(/p_save_revision<>coalesce\(v_attempt\.save_revision,0\)/g) || []).length, 2);
});

test('submission revision conflicts are returned as HTTP conflicts', () => {
  assert.match(studentRoute, /error\?\.code==='22023'\|\|error\?\.code==='40001'\)return res\.status\(409\)/);
});

test('manual submission confirms the latest autosave before submitting', () => {
  assert.match(studentUi, /const saved=await save\(answers,activeIndex\)/);
  assert.match(studentUi, /if\(!saved\)throw new Error/);
  assert.match(studentUi, /submitAssessment\(token\(\),attempt,answers,revision(?:,auto)?\)/);
});

test('automatic submission uses the last confirmed revision instead of attempting a late autosave', () => {
  assert.match(studentUi, /auto\?confirmedSaveRevisionRef\.current:saveRevisionRef\.current/);
  assert.match(studentUi, /confirmedSaveRevisionRef\.current=response\.saveRevision\|\|revision/);
  assert.match(studentUi, /confirmedSaveRevisionRef\.current=saveRevisionRef\.current/);
});

test('the browser API includes the revision in the submission payload', () => {
  assert.match(authApi, /submitAssessment:\(token:string,id:string,answers:Record<string,string>,saveRevision:number\)/);
  assert.match(authApi, /'POST',\{answers,saveRevision\}/);
});
