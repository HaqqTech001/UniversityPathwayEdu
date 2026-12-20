import React, { useEffect, useMemo, useState } from 'react';
import { getStudentToken } from '../context/AuthContext';
import { upecAuthApi } from '../lib/upecAuthApi';

type RawQuestion = {
  id?: string;
  text?: string;
  questionHtml?: string;
  options?: Record<string, string> | string[];
  correctAnswer?: string;
};

const subjects = [
  ['english', 'Use of English'],
  ['mathematics', 'Mathematics'],
  ['physics', 'Physics'],
  ['chemistry', 'Chemistry'],
  ['biology', 'Biology'],
  ['government', 'Government'],
  ['economics', 'Economics'],
  ['literature-in-english', 'Literature in English'],
  ['commerce', 'Commerce'],
  ['accounting', 'Principles of Accounts'],
  ['geography', 'Geography'],
  ['history', 'History'],
  ['crs', 'Christian Religious Studies'],
  ['irs', 'Islamic Religious Studies'],
  ['agricultural-science', 'Agricultural Science'],
] as const;

const cleanText = (value: string) =>
  value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

const getOptions = (question: RawQuestion) => {
  if (Array.isArray(question.options)) {
    return question.options.map((value, index) => [
      String.fromCharCode(65 + index),
      String(value),
    ] as const);
  }
  return Object.entries(question.options || {}).map(([key, value]) => [
    key.toUpperCase(),
    String(value),
  ] as const);
};

const getCorrectAnswer = (question: RawQuestion) =>
  String(question.correctAnswer || '').trim().toUpperCase().replace(/[^A-Z]/g, '');

export default function JambPastQuestions() {
  const [subject, setSubject] = useState('english');
  const [year, setYear] = useState<number | ''>('');
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [yearsLoading, setYearsLoading] = useState(true);
  const [yearsError, setYearsError] = useState('');
  const [questions, setQuestions] = useState<RawQuestion[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [started, setStarted] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  useEffect(() => {
    let active = true;
    const token = getStudentToken();
    setYearsLoading(true);
    setYearsError('');
    setAvailableYears([]);
    setYear('');
    setQuestions([]);
    setStarted(false);
    setSubmitted(false);
    setAnswers({});
    setCurrentIndex(0);

    if (!token) {
      setYearsError('Please sign in again to access past questions.');
      setYearsLoading(false);
      return () => { active = false; };
    }

    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');
    fetch(base + '/api/student/practice/utme/subjects/' + encodeURIComponent(subject) + '/years', {
      headers: { Authorization: 'Bearer ' + token },
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Unable to load available examination years.');
        return data;
      })
      .then(data => {
        if (!active) return;
        const years = (Array.isArray(data.years) ? data.years : [])
          .map((row: any) => Number(typeof row === 'number' || typeof row === 'string' ? row : row?.year))
          .filter((value: number) => Number.isInteger(value) && value > 0)
          .sort((a: number, b: number) => b - a);
        setAvailableYears(years);
        if (years.length) setYear(years[0]);
      })
      .catch(err => {
        if (active) setYearsError(err instanceof Error ? err.message : 'Unable to load examination years.');
      })
      .finally(() => {
        if (active) setYearsLoading(false);
      });

    return () => { active = false; };
  }, [subject]);

  const currentQuestion = questions[currentIndex];
  const currentKey = currentQuestion?.id || String(currentIndex);
  const correctCount = useMemo(() => questions.reduce((total, question, index) => {
    const key = question.id || String(index);
    const correct = getCorrectAnswer(question);
    return total + (correct && answers[key]?.toUpperCase() === correct ? 1 : 0);
  }, 0), [questions, answers]);
  const answeredCount = Object.keys(answers).length;
  const percentage = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;
  const subjectName = subjects.find(([code]) => code === subject)?.[1] || 'Subject';

  const resetAttempt = () => {
    setQuestions([]);
    setNextCursor(null);
    setAnswers({});
    setCurrentIndex(0);
    setStarted(false);
    setSubmitted(false);
    setConfirmSubmit(false);
    setError('');
  };

  const loadQuestions = async (cursor?: string) => {
    if (year === '') return;
    const token = getStudentToken();
    if (!token) {
      setError('Please sign in again to access past questions.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await upecAuthApi.utmePracticeQuestions(token, subject, year, cursor);
      if (!Array.isArray(result.questions)) throw new Error('Questions could not be loaded. Please try again.');
      setQuestions(previous => cursor
        ? [...previous, ...result.questions.filter((item: RawQuestion) => !previous.some(existing => existing.id === item.id))]
        : result.questions);
      setNextCursor(typeof result.pagination?.nextCursor === 'string' ? result.pagination.nextCursor : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load questions.');
    } finally {
      setLoading(false);
    }
  };

  const submitPractice = () => {
    setSubmitted(true);
    setConfirmSubmit(false);
    setCurrentIndex(0);
  };

  if (submitted) {
    return (
      <section className="mx-auto max-w-4xl space-y-5" aria-label="Practice result">
        <div className="rounded-2xl bg-[#111A43] p-6 text-white sm:p-8">
          <p className="text-xs font-bold uppercase tracking-wider text-[#D5A75B]">Practice result</p>
          <h2 className="mt-2 text-2xl font-extrabold">{correctCount} / {questions.length} correct</h2>
          <p className="mt-1 text-sm text-slate-200">{questions.length ? Math.round(correctCount / questions.length * 100) : 0}%</p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-[#111A43]">Review answers</h3>
          <button type="button" onClick={resetAttempt} className="rounded-lg bg-[#C62839] px-4 py-2 text-sm font-bold text-white">Practise again</button>
        </div>
        <ol className="space-y-4">
          {questions.map((question, index) => {
            const key = question.id || String(index);
            const selected = answers[key];
            const correct = getCorrectAnswer(question);
            return (
              <li key={key} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="font-semibold leading-7 text-[#111A43]">{index + 1}. {cleanText(question.text || question.questionHtml || 'Question text unavailable')}</p>
                <div className="mt-3 space-y-2">
                  {getOptions(question).map(([letter, value]) => {
                    const isCorrect = correct === letter;
                    const isSelected = selected === letter;
                    return (
                      <div key={letter} className={'rounded-lg border p-3 text-sm ' + (isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : isSelected ? 'border-red-300 bg-red-50 text-red-900' : 'border-slate-200 text-slate-700')}>
                        <span className="mr-2 font-bold">{letter}.</span>{cleanText(value)}
                        {isCorrect && <span className="ml-2 font-semibold">Correct answer</span>}
                        {isSelected && !isCorrect && <span className="ml-2 font-semibold">Your answer</span>}
                      </div>
                    );
                  })}
                </div>
                {!correct && <p className="mt-2 text-xs text-slate-500">The answer key is not available for this question.</p>}
              </li>
            );
          })}
        </ol>
      </section>
    );
  }

  if (started && currentQuestion) {
    const options = getOptions(currentQuestion);
    return (
      <section className="mx-auto max-w-5xl space-y-5" aria-label="JAMB practice session">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-[#111A43]">{subjectName}</h2>
            <p className="text-sm text-slate-500">JAMB UTME · {year}</p>
          </div>
          <p className="text-sm font-semibold text-slate-600">{currentIndex + 1} of {questions.length}</p>
        </header>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
          <div className="h-full bg-[#C62839] transition-all" style={{ width: percentage + '%' }} />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Question {currentIndex + 1}</p>
          <h3 className="mt-3 text-base font-semibold leading-8 text-[#111A43]">{cleanText(currentQuestion.text || currentQuestion.questionHtml || 'Question text unavailable')}</h3>
          <fieldset className="mt-5 space-y-3">
            <legend className="sr-only">Choose one answer</legend>
            {options.map(([letter, value]) => (
              <label key={letter} className={'flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm ' + (answers[currentKey] === letter ? 'border-[#C62839] bg-red-50' : 'border-slate-200 hover:border-slate-400')}>
                <input type="radio" name={'question-' + currentKey} value={letter} checked={answers[currentKey] === letter} onChange={() => setAnswers(previous => ({ ...previous, [currentKey]: letter }))} className="mt-1 accent-red-700" />
                <span><strong className="mr-2">{letter}.</strong>{cleanText(value)}</span>
              </label>
            ))}
          </fieldset>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" disabled={currentIndex === 0} onClick={() => setCurrentIndex(index => index - 1)} className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-bold text-[#111A43] disabled:opacity-40">Previous</button>
          {currentIndex < questions.length - 1
            ? <button type="button" onClick={() => setCurrentIndex(index => index + 1)} className="rounded-lg bg-[#111A43] px-5 py-3 text-sm font-bold text-white">Next</button>
            : <button type="button" onClick={() => setConfirmSubmit(true)} className="rounded-lg bg-[#C62839] px-5 py-3 text-sm font-bold text-white">Submit practice</button>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[#111A43]">Question navigation</h4>
            <p className="text-xs text-slate-500">{answeredCount} answered · {questions.length - answeredCount} unanswered</p>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-10">
            {questions.map((question, index) => {
              const key = question.id || String(index);
              return <button key={key} type="button" onClick={() => setCurrentIndex(index)} aria-label={'Go to question ' + (index + 1)} aria-current={index === currentIndex ? 'step' : undefined} className={'h-10 rounded-lg text-sm font-bold ' + (index === currentIndex ? 'bg-[#111A43] text-white' : answers[key] ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700')}>{index + 1}</button>;
            })}
          </div>
        </div>
        {confirmSubmit && <div role="dialog" aria-modal="true" aria-labelledby="submit-practice-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 id="submit-practice-title" className="text-lg font-bold text-[#111A43]">Submit practice?</h3>
            <p className="mt-2 text-sm text-slate-600">You have answered {answeredCount} of {questions.length} questions. {questions.length - answeredCount} are unanswered.</p>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setConfirmSubmit(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold">Continue practising</button>
              <button type="button" onClick={submitPractice} className="rounded-lg bg-[#C62839] px-4 py-2 text-sm font-bold text-white">Submit</button>
            </div>
          </div>
        </div>}
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-4xl space-y-5" aria-labelledby="past-questions-heading">
      <div>
        <h2 id="past-questions-heading" className="text-lg font-extrabold text-[#111A43]">JAMB past questions</h2>
        <p className="mt-1 text-sm text-slate-500">Choose a subject and examination year to begin practising.</p>
      </div>
      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-sm font-semibold text-[#111A43]">
          Subject
          <select value={subject} onChange={event => setSubject(event.target.value)} className="rounded-xl border border-slate-300 bg-white p-3">
            {subjects.map(([code, label]) => <option value={code} key={code}>{label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-semibold text-[#111A43]">
          Examination year
          <select value={year} onChange={event => setYear(Number(event.target.value))} disabled={yearsLoading || !availableYears.length} className="rounded-xl border border-slate-300 bg-white p-3 disabled:bg-slate-50">
            {yearsLoading && <option value="">Loading years…</option>}
            {!yearsLoading && !availableYears.length && <option value="">No years available</option>}
            {availableYears.map(value => <option value={value} key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {yearsError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{yearsError}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!yearsLoading && !yearsError && !availableYears.length && <p role="status" className="text-sm text-slate-500">No past-question years are currently available for this subject.</p>}
      {questions.length > 0 && !started && <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-semibold text-[#111A43]">{questions.length} questions loaded · {subjectName} · {year}</p>
        {nextCursor && <button type="button" onClick={() => void loadQuestions(nextCursor)} disabled={loading} className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold disabled:opacity-50">{loading ? 'Loading…' : 'Load more questions'}</button>}
      </div>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => { if (questions.length) setStarted(true); else { resetAttempt(); void loadQuestions(); } }} disabled={loading || yearsLoading || year === '' || !availableYears.length} className="rounded-xl bg-[#C62839] px-6 py-3 text-sm font-bold text-white disabled:opacity-50">
          {loading ? 'Loading questions…' : questions.length ? 'Begin practice' : 'Start practice'}
        </button>
        {questions.length > 0 && nextCursor && <button type="button" onClick={() => void loadQuestions(nextCursor)} disabled={loading} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-[#111A43] disabled:opacity-50">{loading ? 'Loading…' : 'Load more questions'}</button>}
      </div>
      <p className="text-xs text-slate-500">Questions are provided for practice and are not an official JAMB examination.</p>
    </section>
  );
}
