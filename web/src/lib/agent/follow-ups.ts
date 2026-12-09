const OPEN = '<<<follow-ups';
const CLOSE = '>>>';
const MAX = 3;

/**
 * Splits the follow-up block the prompt asks the model to end an answer with
 * off the answer text. The block is cut from its opening marker on even
 * before it closes, and so is a marker still arriving ("<<<fol") on the last
 * line, so a block still streaming never flashes as prose.
 */
export function splitFollowUps(text: string): { body: string; followUps: string[] } {
  const tail = text.slice(text.lastIndexOf('\n') + 1);
  const start = text.includes(OPEN) ? text.lastIndexOf(OPEN) : tail && OPEN.startsWith(tail) ? text.length - tail.length : -1;
  if (start === -1) return { body: text, followUps: [] };
  const end = text.indexOf(CLOSE, start + OPEN.length);
  const block = end === -1 ? '' : text.slice(start + OPEN.length, end);
  const lines = block
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);
  const followUps = [...new Set(lines)].slice(0, MAX);
  const rest = end === -1 ? '' : text.slice(end + CLOSE.length);
  return { body: (text.slice(0, start) + rest).trimEnd(), followUps };
}
