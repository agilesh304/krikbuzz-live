import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAsk, REFUSAL } from '../../server/ai/ask.js';
import { ALL_SITUATIONS, fillIn, isUsable, landmark, situationOf } from '../../server/ai/commentary.js';
import { buildFacts } from '../../server/ai/facts.js';
import { findProblem, numbersIn } from '../../server/ai/guard.js';
import { createLLM } from '../../server/ai/llm.js';
import { createModeration, isAbusive } from '../../server/ai/moderation.js';
import { createSummary } from '../../server/ai/summary.js';
import { bowl } from '../../server/simulator.js';
import { buildInnings } from '../../shared/cricket.js';
import { applyBall, startGame } from '../../shared/state.js';
import { surname } from '../../shared/teams.js';
import { seededRandom } from '../helpers.js';

const random = seededRandom(11);
let state = startGame('KON', 'DEC');
const balls = [];
while (!(state.innings === 2 && state.over === 12)) {
  const ball = { seq: balls.length + 1, ...bowl(state, random) };
  balls.push(ball);
  state = applyBall(state, ball);
}
const facts = buildFacts(balls);
const [first, second] = [...buildInnings(balls, 1).batters].sort((a, b) => b.runs - a.runs);
const factFor = (batter) => facts.find((fact) => fact.id === `bat_1_${surname(batter.name)}`);

/** A model that always gives this reply. */
const modelSaying = (data) => ({ isReady: () => true, ask: async () => ({ data, model: 'fake' }) });
const noModel = { isReady: () => false, ask: async () => null };

// ---- the guard ----

test('numbers are found as digits and as words, but "a six" is a shot', () => {
  assert.deepEqual(numbersIn('55/3 after 16.3'), [55, 3, 16.3]);
  assert.deepEqual(numbersIn('eight sixes'), [8]);
  assert.deepEqual(numbersIn('he hit a six in the 2nd innings'), []);
});

test('an invented number, a borrowed number and an unknown player are all caught', () => {
  const used = [factFor(first), factFor(second)];
  const [a, b] = [first, second].map((batter) => surname(batter.name));
  assert.equal(findProblem(`${a} made ${first.runs} and ${b} made ${second.runs}.`, used), null);
  assert.match(findProblem(`${a} made ${first.runs + 100}.`, used), /not in the facts/);
  assert.match(findProblem(`${b} made ${first.runs} and ${a} made ${second.runs}.`, used), /not in the facts/, 'right numbers, wrong players');
  assert.match(findProblem('Kurup made it look easy.', used), /Kurup/);
});

// ---- ask ----

test('a grounded answer goes through with its evidence', async () => {
  const ask = createAsk({ llm: modelSaying({ answerable: true, answer: `${first.name} is top with ${first.runs}.`, facts: ['top_scorer'] }) });
  const reply = await ask('Who is the top scorer?', balls.filter((ball) => ball.innings === 1));
  assert.equal(reply.source, 'ai');
  assert.match(reply.answer, new RegExp(String(first.runs)));
  assert.ok(reply.facts[0].seqs.length > 0);
});

test('an answer with an invented number is replaced by the fact itself', async () => {
  const ask = createAsk({ llm: modelSaying({ answerable: true, answer: `${first.name} smashed 199!`, facts: [`bat_1_${surname(first.name)}`] }) });
  const reply = await ask('How many did he get?', balls);
  assert.equal(reply.source, 'record');
  assert.doesNotMatch(reply.answer, /199/);
  assert.match(reply.answer, new RegExp(`: ${first.runs} off`));
});

test('no facts cited, or a fact that does not exist, means a refusal', async () => {
  for (const used of [[], ['the_weather']]) {
    const ask = createAsk({ llm: modelSaying({ answerable: true, answer: 'It will rain at 9.', facts: used }) });
    assert.deepEqual((await ask('Will it rain?', balls)).answer, REFUSAL);
  }
});

test('without a model it still answers from the record, and still refuses', async () => {
  const ask = createAsk({ llm: noModel });
  const top = await ask('who is the top scorer?', balls);
  assert.equal(top.answerable, true);
  assert.match(top.answer, /^Top scorer of the match/);
  const player = await ask(`how many did ${surname(second.name).toLowerCase()} get`, balls);
  assert.match(player.answer, new RegExp(second.name));
  for (const question of ['Will it rain later?', 'Who won the 2011 World Cup?', 'What is the capital of France?']) {
    assert.equal((await ask(question, balls)).answerable, false, question);
  }
});

test('summary highlights that fail the check are swapped for plain facts', async () => {
  const summarise = createSummary({ llm: modelSaying({ highlights: [
    { title: 'Leading the way', text: `${first.name} made ${first.runs}.`, fact: 'top_scorer_1' },
    { title: 'A mad over', text: 'It went for 99.', fact: 'big_over_1' },
  ] }) });
  const { highlights } = await summarise(balls, 1);
  assert.equal(highlights.length, 3);
  assert.equal(highlights[0].title, 'Leading the way');
  assert.ok(highlights.every(({ text }) => !text.includes('99.')));
});

// ---- commentary ----

test('commentary lines with digits, names, claims or the wrong outcome are thrown away', () => {
  const four = situationOf({ batRuns: 4, zone: 'cover' });
  assert.equal(isUsable('{batter} leans in and threads it past cover for four.', four), true);
  assert.equal(isUsable('{batter} moves to 48 with that one.', four), false, 'digit');
  assert.equal(isUsable('Lovely shot from Sharma, all along the ground.', four), false, 'no blank, and a name');
  assert.equal(isUsable('{batter} beats Sharma at cover, lovely timing.', four), false, 'a made-up name');
  assert.equal(isUsable('Another boundary for {batter}, that is his third.', four), false, 'claims history');
  assert.equal(isUsable('{batter} launches it for six over cover.', four), false, 'wrong outcome');
  assert.equal(isUsable('{fielder} can only watch as {batter} drives.', four), false, 'nobody fielded it');
});

test('every possible ball has a listed situation', () => {
  const listed = new Set(ALL_SITUATIONS);
  for (const ball of balls) assert.ok(listed.has(situationOf(ball)), situationOf(ball));
});

test('names and landmarks are filled in by code', () => {
  const ball = { striker: 'T. Barve', bowler: 'C. Yellapu', wicket: { kind: 'caught', fielder: 'G. Talwar' } };
  assert.equal(fillIn('{batter} picks out {fielder} off {bowler}.', ball), 'Barve picks out Talwar off Yellapu.');
  const fifty = Array.from({ length: 13 }, (_, i) => ({ seq: i + 1, innings: 1, striker: 'T. Barve', batRuns: 4, wicket: null, extraType: null }));
  assert.equal(landmark(fifty[12], fifty), " That's 50 for Barve, off 13 balls.");
  assert.equal(landmark(fifty[11], fifty), '');
});

// ---- moderation ----

test('the word list blocks abuse, even when it is dressed up', () => {
  for (const text of ['you are a f*cking idiot', 'F U C K this umpire', 'sh1t bowling', 'teri maa ki chut madarchod', 'chutiya umpire', 'go die', 'you absolute moron']) {
    assert.equal(isAbusive(text), true, text);
  }
});

test('the word list leaves cricket alone', () => {
  for (const text of ['What a shot!', 'killer ball from Gawas', 'he destroyed the bowling', 'SIXXXXX', 'Sripada is on fire', 'class act', 'need 29 off 21, ho jayega', 'Shikhar would have hit that', 'bowled him! what a pitch', 'Assam boys cheering', 'they need 10 from 5']) {
    assert.equal(isAbusive(text), false, text);
  }
});

test('the model catches what the list cannot, and the list holds when the model is away', async () => {
  const sly = 'people from that city should not be allowed to exist';
  assert.equal((await createModeration({ llm: modelSaying({ block: true }) })(sly)).allowed, false);
  assert.equal((await createModeration({ llm: noModel })('What a shot!')).allowed, true);
  assert.equal((await createModeration({ llm: noModel })('madarchod')).allowed, false);
  assert.equal((await createModeration({ llm: modelSaying({ nonsense: 1 }) })('fine')).allowed, true);
});

// ---- the chain of models ----

test('when a model hits its limit the next one answers, and the first one rests', async (t) => {
  const called = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    called.push(new URL(url).hostname);
    if (url.includes('groq')) return new Response('slow down', { status: 429, headers: { 'retry-after': '60' } });
    return Response.json({ choices: [{ message: { content: '{"block": false}' } }] });
  });
  t.mock.method(console, 'error', () => {});
  const llm = createLLM({ keys: { groq: 'k', gemini: 'k' } });
  const reply = await llm.ask('moderation', { system: '', user: '' });
  assert.deepEqual(reply.data, { block: false });
  assert.match(reply.model, /^gemini/);
  await llm.ask('moderation', { system: '', user: '' });
  assert.deepEqual(called.map((host) => host.includes('groq')), [true, false, false], 'groq is not asked again while it rests');
});

test('no keys means null, not an error', async () => {
  assert.equal(await createLLM({ keys: {} }).ask('ask', { system: '', user: '' }), null);
});
