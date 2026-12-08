// lib/forms.js - the rules for what a form and an answer may contain.
// Used by the server so nothing malformed is ever saved.

const TYPES = ['short', 'long', 'email', 'number', 'choice', 'multi', 'rating', 'yesno', 'date'];
const LIMITS = { questions: 50, title: 200, help: 500, option: 120, options: 20, text: 5000 };

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function emptyForm() {
  return {
    title: 'Untitled form',
    description: '',
    thankYou: 'Thanks! Your answers have been sent.',
    published: false,
    questions: [],
    updatedAt: null,
  };
}

/** Cleans a form sent by the admin page. Throws a friendly error if it can't be used. */
function cleanForm(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.questions)) throw Object.assign(new Error('That doesn\'t look like a form.'), { status: 400 });
  if (input.questions.length > LIMITS.questions) throw Object.assign(new Error(`A form can have up to ${LIMITS.questions} questions.`), { status: 400 });
  const seen = new Set();
  const questions = input.questions.map((q) => {
    const type = TYPES.includes(q && q.type) ? q.type : 'short';
    let id = str(q && q.id, 40) || uid();
    if (seen.has(id)) id = uid();
    seen.add(id);
    const out = { id, type, title: str(q.title, LIMITS.title) || 'Untitled question', help: str(q.help, LIMITS.help), required: !!q.required };
    if (type === 'choice' || type === 'multi') {
      const opts = (Array.isArray(q.options) ? q.options : []).map((o) => str(o, LIMITS.option)).filter(Boolean);
      out.options = [...new Set(opts)].slice(0, LIMITS.options);
      if (out.options.length < 2) throw Object.assign(new Error(`"${out.title}" needs at least 2 options.`), { status: 400 });
    }
    return out;
  });
  return {
    title: str(input.title, LIMITS.title) || 'Untitled form',
    description: str(input.description, 1000),
    thankYou: str(input.thankYou, 500) || 'Thanks! Your answers have been sent.',
    published: !!input.published,
    questions,
    updatedAt: new Date().toISOString(),
  };
}

/** Checks a visitor's answers against the form. Returns { answers } or { error }. */
function checkAnswers(form, input) {
  const given = input && typeof input === 'object' ? input : {};
  const answers = {};
  for (const q of form.questions) {
    let v = given[q.id];
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
    if (empty) {
      if (q.required) return { error: `Please answer: "${q.title}"` };
      continue;
    }
    switch (q.type) {
      case 'short': case 'long':
        if (typeof v !== 'string') return { error: `"${q.title}" needs text.` };
        v = v.trim().slice(0, q.type === 'short' ? 500 : LIMITS.text);
        if (!v && q.required) return { error: `Please answer: "${q.title}"` };
        break;
      case 'email':
        if (typeof v !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())) return { error: `"${q.title}" needs a valid email address.` };
        v = v.trim().slice(0, 254);
        break;
      case 'number':
        v = Number(v);
        if (!Number.isFinite(v)) return { error: `"${q.title}" needs a number.` };
        break;
      case 'choice':
        if (!q.options.includes(v)) return { error: `Choose one of the options for "${q.title}".` };
        break;
      case 'multi':
        if (!Array.isArray(v) || !v.every((x) => q.options.includes(x))) return { error: `Choose from the options for "${q.title}".` };
        v = q.options.filter((o) => v.includes(o));
        break;
      case 'rating':
        v = Number(v);
        if (!Number.isInteger(v) || v < 1 || v > 5) return { error: `"${q.title}" needs a rating from 1 to 5.` };
        break;
      case 'yesno':
        if (v !== 'Yes' && v !== 'No') return { error: `Answer yes or no for "${q.title}".` };
        break;
      case 'date':
        if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) return { error: `"${q.title}" needs a date.` };
        break;
      default:
        continue;
    }
    if (v !== '' && v !== undefined) answers[q.id] = v;
  }
  return { answers };
}

/** What visitors may see: no draft flags or timestamps. */
function publicForm(form) {
  return { title: form.title, description: form.description, thankYou: form.thankYou, questions: form.questions };
}

module.exports = { TYPES, emptyForm, cleanForm, checkAnswers, publicForm, uid };
