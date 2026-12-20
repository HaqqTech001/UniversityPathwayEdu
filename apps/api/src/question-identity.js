import crypto from 'node:crypto';

const decodeEntities = value => String(value ?? '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&#(x[0-9a-f]+|\d+);/gi, (_match, code) => {
    const point = code[0].toLowerCase() === 'x'
      ? Number.parseInt(code.slice(1), 16)
      : Number.parseInt(code, 10);
    return Number.isFinite(point) && point > 0 && point <= 0x10ffff
      ? String.fromCodePoint(point)
      : ' ';
  });

export function normalizeQuestionText(value) {
  return decodeEntities(value)
    .normalize('NFKC')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const readQuestionPrompt = question => question?.text
  ?? question?.prompt
  ?? question?.question
  ?? question?.questionText
  ?? question?.questionHtml
  ?? '';

const readOptions = question => {
  const raw = question?.options ?? question?.option ?? question?.answers ?? {};
  if (Array.isArray(raw)) {
    return raw.map((item, index) => normalizeQuestionText(
      typeof item === 'object' && item !== null ? item.text ?? item.value ?? '' : item
    )).filter(Boolean);
  }
  if (!raw || typeof raw !== 'object') return [];
  return Object.values(raw).map(item => normalizeQuestionText(
    typeof item === 'object' && item !== null ? item.text ?? item.value ?? '' : item
  )).filter(Boolean);
};

/**
 * Fingerprints the visible question content, not the provider's ID.
 * Option order is ignored so the same paper item is recognised after shuffling.
 * Questions without a usable prompt and at least two options are intentionally
 * left un-fingerprinted rather than risking a false duplicate.
 */
export function questionFingerprint(question) {
  const prompt = normalizeQuestionText(readQuestionPrompt(question));
  const options = [...new Set(readOptions(question))].sort();
  if (!prompt || options.length < 2) return null;
  const canonical = JSON.stringify({ prompt, options });
  return 'sha256:' + crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

const tokenBigrams = value => {
  const tokens = normalizeQuestionText(value).split(' ').filter(Boolean);
  if (tokens.length < 2) return new Set(tokens);
  return new Set(tokens.slice(0, -1).map((token, index) => token + ' ' + tokens[index + 1]));
};

/**
 * Similarity is a review signal only. It must never automatically merge questions:
 * two legitimately different questions can have similar wording.
 */
export function questionPromptSimilarity(left, right) {
  const a = tokenBigrams(readQuestionPrompt(left));
  const b = tokenBigrams(readQuestionPrompt(right));
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return (2 * intersection) / (a.size + b.size);
}

export function withQuestionFingerprint(question) {
  const fingerprint = questionFingerprint(question);
  return fingerprint ? { ...question, contentFingerprint: fingerprint } : { ...question };
}

/**
 * Removes exact duplicates across provider batches while retaining provenance.
 * The first encountered question is kept; later provider records are attached
 * to its sources array for audit and provider attribution.
 */
export function deduplicateQuestions(questions = []) {
  const unique = [];
  const duplicates = [];
  const indexByFingerprint = new Map();

  for (const question of questions) {
    const fingerprint = questionFingerprint(question);
    if (!fingerprint) {
      unique.push({ ...question });
      continue;
    }
    const existingIndex = indexByFingerprint.get(fingerprint);
    if (existingIndex === undefined) {
      const sources = question.sourceProvider ? [question.sourceProvider] : [];
      indexByFingerprint.set(fingerprint, unique.length);
      unique.push({ ...question, contentFingerprint: fingerprint, sources });
      continue;
    }
    const existing = unique[existingIndex];
    const source = question.sourceProvider;
    const sources = source && !existing.sources.includes(source)
      ? [...existing.sources, source]
      : existing.sources;
    const providerIds = [...new Set([
      ...(Array.isArray(existing.providerIds) ? existing.providerIds : existing.id == null ? [] : [String(existing.id)]),
      ...(question.id == null ? [] : [String(question.id)])
    ])];
    unique[existingIndex] = { ...existing, sources, providerIds };
    duplicates.push({
      fingerprint,
      duplicateProvider: source ?? null,
      duplicateId: question.id == null ? null : String(question.id),
      keptId: existing.id == null ? null : String(existing.id)
    });
  }

  return { questions: unique, duplicates };
}
