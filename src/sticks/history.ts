/**
 * Wording for the Results list entries the stick race adds besides the winner. Pure, so it's
 * tested; app.js only puts the text on the page.
 */

/**
 * The note for a "two sticks fell together" moment: the temple rule is that the draw doesn't
 * count and the cup is shaken again, so both sticks go back in and stay in the race.
 */
export function doubleFallNote(names: readonly string[], sticks: readonly number[]): string {
  const fell = sticks.map((i) => names[i] ?? "?");
  const who = fell.length > 1 ? `${fell.slice(0, -1).join(", ")} & ${fell[fell.length - 1]}` : fell[0] ?? "";
  return `${fell.length} quẻ cùng rơi (${fell.length} sticks fell together): ${who} — xin lại (shaken again)`;
}
