const OPEN = '<<<follow-ups';
const CLOSE = '>>>';
const MAX = 3;

/**
 * Splits the follow-up block the prompt asks the model to end an answer with
 * off the answer text. The block is cut from its opening marker on even
 * before it closes, so a block still streaming never flashes as prose.
 */
export function splitFollowUps(text: string): { body: string; followUps: string[] } {
  const start = text.lastIndexOf(OPEN);
  if (start === -1) return { body: text, followUps: [] };
  const end = text.indexOf(CLOSE, start + OPEN.length);
  const block = end === -1 ? '' : text.slice(start + OPEN.length, end);
  const followUps = block
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, MAX);
  const rest = end === -1 ? '' : text.slice(end + CLOSE.length);
  return { body: (text.slice(0, start) + rest).trimEnd(), followUps };
}
