// Everything the app knows about a game, worked out from its stored balls and
// written as short numbered facts. "Ask the match" and the innings summary may
// only say what is in this list. If it isn't here, the answer is "not on record".
import { TEAMS, surname } from '../../shared/teams.js';
import { buildInnings, buildResult, buildScoreboard, oversText, ratePerOver } from '../../shared/cricket.js';

const teamName = (code) => TEAMS[code].name;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const seqs = (balls) => balls.map((ball) => ball.seq);

export function howOut(out) {
  if (!out) return 'not out';
  if (out.kind === 'caught') return out.fielder === out.bowler ? `caught and bowled ${out.bowler}` : `caught ${out.fielder}, bowled ${out.bowler}`;
  if (out.kind === 'run out') return `run out by ${out.fielder}`;
  return out.kind === 'lbw' ? `lbw to ${out.bowler}` : `bowled ${out.bowler}`;
}

const outcome = (ball) => {
  if (ball.wicket) return `wicket, ${surname(ball.striker)} ${ball.wicket.kind}`;
  if (ball.extraType === 'wide') return 'wide';
  if (ball.extraType === 'noball') return `no-ball, ${count(ball.batRuns, 'run')} off the bat`;
  if (ball.extraType === 'legbye') return 'leg bye';
  return { 0: 'no run', 4: 'four', 6: 'six' }[ball.batRuns] ?? count(ball.batRuns, 'run');
};

/** Best first: most runs, then fewest balls. */
const byRuns = (a, b) => b.runs - a.runs || a.balls - b.balls;
/** Best first: most wickets, then fewest runs. */
const byWickets = (a, b) => b.wickets - a.wickets || a.runs - b.runs;

/**
 * Each fact is { id, text, title, value, detail, team, seqs }.
 * `text` is what the model reads. The rest is how the app shows it.
 * `seqs` are the balls that prove it.
 */
export function buildFacts(balls) {
  const facts = [];
  const add = (id, text, show = {}) => facts.push({ id, text, title: null, value: null, detail: null, team: null, seqs: [], ...show });

  const board = buildScoreboard(balls);
  if (!board) return facts;
  const cards = [buildInnings(balls, 1), buildInnings(balls, 2)].filter(Boolean);
  const result = buildResult(balls);
  const last = balls.at(-1);

  add('teams', `Teams: ${teamName(cards[0].batting)} batted first against ${teamName(cards[0].bowling)}. 20 overs a side.`,
    { title: 'Teams', detail: `${teamName(cards[0].batting)} v ${teamName(cards[0].bowling)}` });

  // ---- the match right now ----
  const chasing = board.innings === 2;
  if (result) {
    const text = result.tie ? 'The match is tied.' : `${teamName(result.winner)} won ${result.margin}.`;
    add('result', `Result: ${text}`, { title: 'Result', detail: text, team: result.winner });
  } else {
    add('result', 'Result: the match is still being played, so nobody has won yet.', { title: 'Result', detail: 'Still being played' });
  }
  add('now', `Score now: ${teamName(board.batting)} ${board.score}/${board.wickets} after ${board.overs} overs, innings ${board.innings}.${
    chasing && !result ? ` Target ${board.target}. They need ${board.needed} from ${count(board.ballsLeft, 'ball')}.` : ''}`,
  { title: teamName(board.batting), value: `${board.score}/${board.wickets}`, detail: `${board.overs} overs`, team: board.batting });
  add('rates', `Run rates now: ${teamName(board.batting)} are scoring at ${board.runRate.toFixed(2)} an over.${
    board.requiredRate !== null && !result ? ` They need ${board.requiredRate.toFixed(2)} an over.` : ''}`,
  { title: 'Run rate', value: board.runRate.toFixed(2), detail: board.requiredRate !== null && !result ? `Needs ${board.requiredRate.toFixed(2)}` : 'an over', team: board.batting });

  const live = cards.at(-1);
  if (!live.finished) {
    const names = new Set([last.striker, last.nonStriker]);
    const crease = live.batters.filter((b) => names.has(b.name) && !b.out);
    const bowler = live.bowlers.find((b) => b.name === last.bowler);
    add('crease', `Batting now: ${crease.map((b) => `${b.name} ${b.runs} off ${b.balls}`).join(' and ')}. Last bowler: ${bowler.name} ${bowler.wickets}/${bowler.runs} in ${bowler.overs} overs.`,
      { title: 'At the crease', detail: crease.map((b) => `${surname(b.name)} ${b.runs} (${b.balls})`).join(', '), team: live.batting });
  }
  add('last_ball', `Last ball (${last.over}.${last.ball}): ${last.bowler} to ${last.striker}, ${outcome(last)}, ${last.kmh} km/h, hit towards ${last.zone}.`,
    { title: `Ball ${last.over}.${last.ball}`, detail: outcome(last), team: last.batting, seqs: [last.seq] });
  const thisOver = balls.filter((b) => b.innings === last.innings && b.over === last.over);
  add('this_over', `Current over (over ${last.over + 1}): ${thisOver.map(outcome).join('; ')}. Runs in it: ${thisOver.reduce((sum, b) => sum + b.runs, 0)}.`,
    { title: `Over ${last.over + 1}`, value: String(thisOver.reduce((sum, b) => sum + b.runs, 0)), detail: 'runs so far', team: last.batting, seqs: seqs(thisOver) });
  const lastWicket = balls.findLast((b) => b.wicket);
  if (lastWicket) {
    add('last_wicket', `Last wicket: ${lastWicket.striker} (${teamName(lastWicket.batting)}), ${howOut({ ...lastWicket.wicket, bowler: lastWicket.bowler })}, at ${lastWicket.score}/${lastWicket.wickets} in over ${lastWicket.over + 1}.`,
      { title: lastWicket.striker, value: `${lastWicket.score}/${lastWicket.wickets}`, detail: howOut({ ...lastWicket.wicket, bowler: lastWicket.bowler }), team: lastWicket.batting, seqs: [lastWicket.seq] });
  }

  // ---- leaders over the whole match ----
  const allBatters = cards.flatMap((card) => card.batters.map((b) => ({ ...b, team: card.batting }))).sort(byRuns);
  const topRuns = allBatters.filter((b) => b.runs === allBatters[0].runs);
  add('top_scorer', `Top scorer of the match: ${topRuns.map((b) => `${b.name} (${teamName(b.team)}) with ${b.runs} off ${b.balls} balls`).join(', level with ')}.`,
    { title: topRuns[0].name, value: String(topRuns[0].runs), detail: `off ${count(topRuns[0].balls, 'ball')}`, team: topRuns[0].team, seqs: seqs(balls.filter((b) => b.striker === topRuns[0].name)) });
  const allBowlers = cards.flatMap((card) => card.bowlers.map((b) => ({ ...b, team: card.bowling }))).sort(byWickets);
  add('best_bowler', `Best bowling of the match: ${allBowlers[0].name} (${teamName(allBowlers[0].team)}) with ${allBowlers[0].wickets}/${allBowlers[0].runs} in ${allBowlers[0].overs} overs.`,
    { title: allBowlers[0].name, value: `${allBowlers[0].wickets}/${allBowlers[0].runs}`, detail: `${allBowlers[0].overs} overs`, team: allBowlers[0].team, seqs: seqs(balls.filter((b) => b.bowler === allBowlers[0].name && b.wicket)) });
  const fastest = balls.reduce((a, b) => (b.kmh > a.kmh ? b : a));
  add('fastest', `Fastest ball: ${fastest.kmh} km/h by ${fastest.bowler} (${teamName(fastest.bowling)}).`,
    { title: fastest.bowler, value: String(fastest.kmh), detail: 'km/h, the fastest ball', team: fastest.bowling, seqs: [fastest.seq] });

  for (const [id, label, test] of [
    ['sixes', 'Sixes', (b) => b.batRuns === 6],
    ['fours', 'Fours', (b) => b.batRuns === 4],
    ['dots', 'Dot balls', (b) => b.runs === 0],
  ]) {
    const all = balls.filter(test);
    const each = cards.map((card) => `${teamName(card.batting)} ${all.filter((b) => b.innings === card.innings).length}`).join(', ');
    add(id, `${label}: ${all.length} in the match. By batting side: ${each}.`, { title: label, value: String(all.length), detail: each, seqs: seqs(all) });
  }

  // ---- each innings ----
  for (const card of cards) {
    const i = card.innings;
    const own = balls.filter((b) => b.innings === i);
    const team = teamName(card.batting);
    const short = TEAMS[card.batting].short;

    add(`innings_${i}`, `Innings ${i}: ${team} ${card.finished ? 'finished on' : 'have reached'} ${card.score}/${card.wickets} in ${card.overs} overs, run rate ${card.runRate.toFixed(2)}.`,
      { title: team, value: `${card.score}/${card.wickets}`, detail: `${card.overs} overs, run rate ${card.runRate.toFixed(2)}`, team: card.batting });

    const best = [...card.batters].sort(byRuns)[0];
    add(`top_scorer_${i}`, `Top scorer for ${team}: ${best.name} with ${best.runs} off ${best.balls} balls.`,
      { title: best.name, value: String(best.runs), detail: `off ${count(best.balls, 'ball')}, top for the ${short}`, team: card.batting, seqs: seqs(own.filter((b) => b.striker === best.name)) });
    const bestBowler = [...card.bowlers].sort(byWickets)[0];
    add(`best_bowler_${i}`, `Best bowler for ${teamName(card.bowling)}: ${bestBowler.name} with ${bestBowler.wickets}/${bestBowler.runs} in ${bestBowler.overs} overs.`,
      { title: bestBowler.name, value: `${bestBowler.wickets}/${bestBowler.runs}`, detail: `${bestBowler.overs} overs, best for the ${TEAMS[card.bowling].short}`, team: card.bowling, seqs: seqs(own.filter((b) => b.bowler === bestBowler.name && b.wicket)) });

    const { wide, noball, legbye, total } = card.extras;
    add(`extras_${i}`, `Extras for ${team}: ${total} (${count(wide, 'wide')}, ${count(noball, 'no-ball')}, ${count(legbye, 'leg bye')}).`,
      { title: 'Extras', value: String(total), detail: `wd ${wide}, nb ${noball}, lb ${legbye}`, team: card.batting, seqs: seqs(own.filter((b) => b.extraType)) });

    add(`overs_${i}`, `Runs per over, ${team}: ${card.byOver.map((o) => `over ${o.over + 1}: ${o.runs}${o.wickets ? ` (${count(o.wickets, 'wicket')})` : ''}`).join(', ')}.`,
      { title: 'Runs per over', detail: `${team}, ${count(card.byOver.length, 'over')}`, team: card.batting });
    const bigOver = card.byOver.reduce((a, b) => (b.runs > a.runs ? b : a));
    const bigOverBalls = own.filter((b) => b.over === bigOver.over);
    add(`big_over_${i}`, `Most expensive over against ${team}: over ${bigOver.over + 1}, ${bigOver.runs} runs, bowled by ${bigOverBalls[0].bowler}.`,
      { title: `Over ${bigOver.over + 1}`, value: String(bigOver.runs), detail: `off ${bigOverBalls[0].bowler}`, team: card.batting, seqs: seqs(bigOverBalls) });

    for (const [name, from, to] of [['Powerplay (overs 1 to 6)', 0, 5], ['Middle overs (7 to 15)', 6, 14], ['Death overs (16 to 20)', 15, 19]]) {
      const overs = card.byOver.filter((o) => o.over >= from && o.over <= to);
      if (overs.length === 0) continue;
      const runs = overs.reduce((sum, o) => sum + o.runs, 0);
      const wickets = overs.reduce((sum, o) => sum + o.wickets, 0);
      const legal = overs.reduce((sum, o) => sum + o.legalBalls, 0);
      add(`phase_${i}_${from}`, `${name}, ${team}: ${runs} runs for ${count(wickets, 'wicket')} in ${oversText(legal)} overs, ${ratePerOver(runs, legal).toFixed(2)} an over.`,
        { title: name, value: `${runs}/${wickets}`, detail: `${ratePerOver(runs, legal).toFixed(2)} an over`, team: card.batting });
    }

    if (card.fallOfWickets.length > 0) {
      add(`fall_${i}`, `Fall of wickets, ${team}: ${card.fallOfWickets.map((f) => `${f.score}/${f.wicket} ${f.batter} (${f.overs})`).join(', ')}.`,
        { title: 'Fall of wickets', value: String(card.wickets), detail: team, team: card.batting, seqs: seqs(own.filter((b) => b.wicket)) });
    }
    const stands = [...card.fallOfWickets.map((f) => ({ runs: f.partnership, wicket: f.wicket })), ...(card.finished && card.wickets === 10 ? [] : [{ runs: card.partnership.runs, wicket: card.wickets + 1 }])];
    const bigStand = stands.reduce((a, b) => (b.runs > a.runs ? b : a));
    add(`stand_${i}`, `Biggest partnership for ${team}: ${bigStand.runs} runs for wicket ${bigStand.wicket}.${card.finished ? '' : ` Current partnership: ${card.partnership.runs} off ${count(card.partnership.balls, 'ball')}.`}`,
      { title: 'Biggest partnership', value: String(bigStand.runs), detail: `for wicket ${bigStand.wicket}, ${short}`, team: card.batting });

    for (const b of card.batters) {
      add(`bat_${i}_${surname(b.name)}`, `${b.name} (${team}, batting): ${b.runs} off ${count(b.balls, 'ball')}, ${count(b.fours, 'four')}, ${count(b.sixes, 'six', 'sixes')}, strike rate ${b.strikeRate.toFixed(0)}, ${howOut(b.out)}${b.out ? ` in over ${b.out.over + 1}` : ''}.`,
        { title: b.name, value: String(b.runs), detail: `off ${count(b.balls, 'ball')}, ${howOut(b.out)}`, team: card.batting, seqs: seqs(own.filter((x) => x.striker === b.name)) });
    }
    const waiting = TEAMS[card.batting].players.filter((name) => !card.batters.some((b) => b.name === name));
    if (waiting.length > 0) {
      add(`to_come_${i}`, `${card.finished ? 'Did not bat' : 'Yet to bat'} for ${team}: ${waiting.join(', ')}.`, { title: card.finished ? 'Did not bat' : 'Yet to bat', detail: waiting.map(surname).join(', '), team: card.batting });
    }
    for (const b of card.bowlers) {
      add(`bowl_${i}_${surname(b.name)}`, `${b.name} (${teamName(card.bowling)}, bowling): ${b.wickets}/${b.runs} in ${b.overs} overs, economy ${b.economy.toFixed(1)}, ${count(b.dots, 'dot ball')}.`,
        { title: b.name, value: `${b.wickets}/${b.runs}`, detail: `${b.overs} overs, economy ${b.economy.toFixed(1)}`, team: card.bowling, seqs: seqs(own.filter((x) => x.bowler === b.name)) });
    }
  }

  // ---- the two sides at the same point ----
  if (chasing) {
    const same = balls.findLast((b) => b.innings === 1 && b.legalBalls <= board.legalBalls);
    if (same) {
      add('same_stage', `At the same stage (${board.overs} overs): ${teamName(cards[0].batting)} were ${same.score}/${same.wickets}, ${teamName(board.batting)} are ${board.score}/${board.wickets}.`,
        { title: `After ${board.overs} overs`, value: `${same.score}/${same.wickets}`, detail: `${teamName(cards[0].batting)} at this stage`, team: cards[0].batting });
    }
  }
  return facts;
}
