import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeQuestionText,
  questionFingerprint,
  questionPromptSimilarity,
  deduplicateQuestions,
  withQuestionFingerprint
} from '../src/question-identity.js';

const alocQuestion = {
  id: 101,
  question: '<p>What is the <b>capital</b> of Nigeria?</p>',
  options: { A: 'Lagos', B: 'Abuja', C: 'Kano', D: 'Ibadan' },
  sourceProvider: 'ALOC Station'
};

test('normalises HTML, entities, Unicode and whitespace', () => {
  assert.equal(
    normalizeQuestionText(' <p>What&nbsp;is &amp; why?</p> '),
    'what is why'
  );
});

test('fingerprint ignores provider IDs, provider and option order', () => {
  const otherProvider = {
    id: 'different-provider-id',
    text: 'WHAT IS THE CAPITAL OF NIGERIA?',
    options: { D: 'Ibadan', C: 'Kano', B: 'Abuja', A: 'Lagos' },
    sourceProvider: 'SdashAPI'
  };
  assert.equal(questionFingerprint(alocQuestion), questionFingerprint(otherProvider));
});

test('fingerprint changes when the actual prompt or options change', () => {
  assert.notEqual(
    questionFingerprint(alocQuestion),
    questionFingerprint({ ...alocQuestion, question: 'What is the capital of Ghana?' })
  );
  assert.notEqual(
    questionFingerprint(alocQuestion),
    questionFingerprint({ ...alocQuestion, options: { A: 'Lagos', B: 'Accra' } })
  );
});

test('does not fingerprint incomplete or non-choice questions', () => {
  assert.equal(questionFingerprint({ question: 'Explain photosynthesis.' }), null);
  assert.equal(questionFingerprint({ options: { A: 'One', B: 'Two' } }), null);
  assert.equal(withQuestionFingerprint({ question: 'Explain photosynthesis.' }).contentFingerprint, undefined);
});

test('deduplicates the same question across providers and retains provenance', () => {
  const sdashQuestion = {
    id: 'sdash-55',
    text: 'What is the capital of Nigeria?',
    options: { A: 'Abuja', B: 'Ibadan', C: 'Lagos', D: 'Kano' },
    sourceProvider: 'SdashAPI'
  };
  const result = deduplicateQuestions([alocQuestion, sdashQuestion]);
  assert.equal(result.questions.length, 1);
  assert.deepEqual(result.questions[0].sources, ['ALOC Station', 'SdashAPI']);
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.duplicates[0].keptId, '101');
  assert.equal(result.duplicates[0].duplicateId, 'sdash-55');
});

test('near-match similarity is exposed as a review signal, not an automatic merge', () => {
  const similar = {
    ...alocQuestion,
    question: 'What is the capital city of Nigeria?'
  };
  assert.ok(questionPromptSimilarity(alocQuestion, similar) > 0);
  assert.equal(deduplicateQuestions([alocQuestion, similar]).questions.length, 2);
});
