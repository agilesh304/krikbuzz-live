// Checks a sentence the model wrote against the facts it says it used.
// It answers one question: is every number and every player in this sentence
// backed by those facts? If not, the sentence is never shown.
import { TEAMS, surname } from '../../shared/teams.js';

const WORDS = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};
const NUMBER_WORD = new RegExp(`\\b(${Object.keys(WORDS).join('|')})\\b`, 'gi');
const SURNAMES = Object.values(TEAMS).flatMap((team) => team.players.map(surname));

/** "55/3 after 16.3" -> 55, 3, 16.3. "eight" -> 8. */
export function numbersIn(text) {
  const plain = text
    .replace(/\b(1|a|one|that) (six|four)\b/gi, '$1')           // "a six" is a shot, not a number
    .replace(/\b(1st|2nd|first|second) innings\b/gi, 'innings');
  const digits = plain.match(/\d+(?:\.\d+)?/g) ?? [];
  const words = [...plain.matchAll(NUMBER_WORD)].map(([word]) => WORDS[word.toLowerCase()]);
  return [...digits.map(Number), ...words];
}

export const playersIn = (text) => SURNAMES.filter((name) => new RegExp(`\\b${name}\\b`).test(text));

/** Returns null if the sentence is fine, or the reason it isn't. */
export function findProblem(sentence, facts) {
  const allText = facts.map((fact) => fact.text).join(' ');
  const known = new Set(numbersIn(allText));
  for (const player of playersIn(sentence)) {
    if (!allText.includes(player)) return `${player} is not in the facts it used`;
  }
  // Part by part, so that "Barve has 47 and Vemula 55" is caught when it's the
  // other way round: a part about one player may only use that player's numbers.
  // The dot in "16.3" isn't the end of a sentence, so a space has to follow.
  for (const part of sentence.split(/[,;:]\s|[.!?](?:\s|$)|\s(?:and|while|but|ahead of|followed by)\s/)) {
    const players = playersIn(part);
    const allowed = players.length === 1
      ? new Set(numbersIn(facts.filter((fact) => fact.text.includes(players[0])).map((fact) => fact.text).join(' ')))
      : known;
    const stray = numbersIn(part).find((number) => !allowed.has(number));
    if (stray !== undefined) return `${stray} is not in the facts it used`;
  }
  return null;
}
