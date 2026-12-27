// Three highlights when an innings ends. Same rule as "Ask the match": the model
// chooses from the facts and words them, and code checks what it wrote.
import { buildFacts } from './facts.js';
import { findProblem } from './guard.js';

const SYSTEM = `You pick the three best stories from one cricket innings, using only the numbered facts you are given.
For each one write a headline of 2 to 5 words and one plain sentence.
Use only numbers and names from the one fact you cite, copied exactly. Never work out a new number. Pick three different facts.
Reply with JSON only: {"highlights": [{"title": "...", "text": "...", "fact": "id"}, ...]}`;

export function createSummary({ llm }) {
  return async function summarise(balls, innings) {
    const own = balls.filter((ball) => ball.innings <= innings);
    const facts = buildFacts(own).filter((fact) => new RegExp(`_${innings}(_|$)`).test(fact.id));
    const reply = await llm.ask('ask', {
      system: SYSTEM,
      user: facts.map((fact) => `[${fact.id}] ${fact.text}`).join('\n'),
      temperature: 0.4,
      timeoutMs: 12_000,
    });

    const highlights = [];
    const isNew = (id) => !highlights.some((highlight) => highlight.fact === id);
    for (const { title, text, fact: id } of Array.isArray(reply?.data?.highlights) ? reply.data.highlights : []) {
      const fact = facts.find((candidate) => candidate.id === id);
      if (!fact || !isNew(id) || typeof title !== 'string' || typeof text !== 'string') continue;
      if (findProblem(`${title}. ${text}`, [fact])) continue;
      highlights.push({ title, text, fact: id, seqs: fact.seqs.slice(-60) });
    }
    const source = highlights.length >= 3 ? 'ai' : 'record';

    // Anything missing or rejected is replaced by a plain fact.
    for (const [id, title] of [[`top_scorer_${innings}`, 'Top of the card'], [`best_bowler_${innings}`, 'Pick of the bowlers'], [`big_over_${innings}`, 'The big over'], [`stand_${innings}`, 'The big stand']]) {
      const fact = facts.find((candidate) => candidate.id === id);
      if (highlights.length < 3 && fact && isNew(id)) highlights.push({ title, text: fact.text, fact: id, seqs: fact.seqs.slice(-60) });
    }
    return { highlights: highlights.slice(0, 3), source };
  };
}
