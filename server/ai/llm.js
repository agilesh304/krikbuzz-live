// Asks a language model for JSON. Every provider here speaks the same protocol
// (OpenAI's chat completions), so switching is a matter of address and name.
//
// Free plans have small daily limits, so each job has a list of models. The
// first one that isn't resting gets the question. A model that fails or says
// "too many requests" rests for a while and the next one is tried. When none is
// left the answer is null, and every caller has a plan for that.

const PROVIDERS = {
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
};

// `perDay` caps commentary, the one job that runs by itself, so that it can't
// use up what fans need for questions and chat.
const JOBS = {
  ask: [
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'gemini', model: 'gemini-flash-lite-latest' },
    { provider: 'mistral', model: 'mistral-small-latest' },
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
  ],
  moderation: [
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
    { provider: 'gemini', model: 'gemini-flash-lite-latest' },
    { provider: 'mistral', model: 'mistral-small-latest' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
  ],
  commentary: [
    { provider: 'mistral', model: 'mistral-small-latest', perDay: 5000 },
    { provider: 'gemini', model: 'gemini-flash-lite-latest', perDay: 150 },
    { provider: 'groq', model: 'openai/gpt-oss-20b', perDay: 30 },
  ],
};

const DAY_MS = 24 * 60 * 60_000;

async function callModel({ provider, model, key, system, user, maxTokens, temperature, timeoutMs }) {
  const response = await fetch(PROVIDERS[provider], {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      response_format: { type: 'json_object' },
      max_tokens: maxTokens,
      temperature,
      // gpt-oss thinks before it answers. None of these jobs needs much of that.
      ...(model.includes('gpt-oss') && { reasoning_effort: 'low' }),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const error = new Error(`${response.status} ${(await response.text()).slice(0, 160)}`);
    if (response.status === 429) error.restMs = (Number(response.headers.get('retry-after')) || 60) * 1000;
    if ([400, 401, 403, 404].includes(response.status)) error.restMs = 10 * 60_000; // wrong key or model: waiting won't fix it soon
    throw error;
  }
  const { choices } = await response.json();
  return JSON.parse(choices[0].message.content.replace(/^```(?:json)?|```$/g, ''));
}

export function createLLM({ keys }) {
  const restingUntil = new Map(); // "provider/model" -> time
  const usedToday = new Map();    // "job provider/model" -> { day, count }

  const underDailyCap = (job, id, perDay) => {
    const day = Math.floor(Date.now() / DAY_MS);
    const used = usedToday.get(`${job} ${id}`);
    return !perDay || used?.day !== day || used.count < perDay;
  };
  const countUse = (job, id) => {
    const day = Math.floor(Date.now() / DAY_MS);
    const used = usedToday.get(`${job} ${id}`);
    usedToday.set(`${job} ${id}`, { day, count: used?.day === day ? used.count + 1 : 1 });
  };

  const ready = (job) => JOBS[job]
    .map((entry) => ({ ...entry, id: `${entry.provider}/${entry.model}`, key: keys[entry.provider] }))
    .filter(({ key, id, perDay }) => key && (restingUntil.get(id) ?? 0) <= Date.now() && underDailyCap(job, id, perDay));

  return {
    isReady: (job) => ready(job).length > 0,

    /** Resolves to { data, model }, or null if no model could answer in time. */
    async ask(job, { system, user, maxTokens = 800, temperature = 0, timeoutMs = 6_000 }) {
      const deadline = Date.now() + timeoutMs;
      for (const entry of ready(job)) {
        const left = deadline - Date.now();
        if (left < 400) break;
        countUse(job, entry.id);
        try {
          const data = await callModel({ ...entry, system, user, maxTokens, temperature, timeoutMs: left });
          return { data, model: entry.id };
        } catch (error) {
          restingUntil.set(entry.id, Date.now() + (error.restMs ?? 10_000));
          console.error(`[ai] ${job}: ${entry.id} failed: ${error.message}`);
        }
      }
      return null;
    },
  };
}
