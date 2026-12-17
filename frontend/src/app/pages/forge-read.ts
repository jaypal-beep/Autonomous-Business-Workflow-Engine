// Reading a description before it goes to the AI (SRS FR-001.1, FR-001.3, FR-001.4). All of this runs in the browser:
// it pulls text out of an uploaded file, ticks off what the description already covers, and asks about what is missing.

/** Text from a .txt/.md file, or the paragraphs of a .docx (a zip with word/document.xml), read in the browser. */
export async function readFileText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.txt') || name.endsWith('.md')) return (await file.text()).trim();
  if (name.endsWith('.docx')) return docxText(new Uint8Array(await file.arrayBuffer()));
  throw new Error('Upload a .docx or .txt file.');
}

async function docxText(zip: Uint8Array): Promise<string> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // End of central directory: the last 0x06054b50 signature.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('That file is not a readable Word document.');
  let p = view.getUint32(eocd + 16, true);
  const count = view.getUint16(eocd + 10, true);
  for (let n = 0; n < count; n++) {
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true), extra = view.getUint16(p + 30, true), comment = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
    if (name === 'word/document.xml') {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const raw = zip.subarray(start, start + size);
      const bytes = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
      return [...doc.getElementsByTagName('w:p')]
        .map((para) => [...para.getElementsByTagName('w:t')].map((t) => t.textContent ?? '').join(''))
        .filter((t) => t.trim()).join('\n').trim();
    }
    p += 46 + nameLen + extra + comment;
  }
  throw new Error('That file is not a readable Word document.');
}

/** What a good description mentions; ticks as the owner writes. */
export const CHECKS = [
  { id: 'roles', icon: 'users', label: 'Who does each step', test: (t: string) => roleCount(t) >= 2 },
  { id: 'time', icon: 'clock', label: 'Time limits', test: (t: string) => TIME.test(t) },
  { id: 'rules', icon: 'flows', label: 'Rules and conditions', test: (t: string) => RULE.test(t) },
  { id: 'missing', icon: 'undo', label: 'If something is missing', test: (t: string) => MISSING.test(t) },
  { id: 'approve', icon: 'approve', label: 'Final approval', test: (t: string) => APPROVE.test(t) },
];

const ROLES = /\b(applicant|citizen|parent|architect|clerk|officer|inspector|engineer|registrar|commissioner|planner|approver|head|manager|auditor|cashier)s?\b|અરજદાર|કારકુન|અધિકારી|નિરીક્ષક|ઇજનેર|રજિસ્ટ્રાર|કમિશનર/gi;
const TIME = /\b(within|in)\s+\d+\s*(working\s+)?(day|hour|week)s?\b|\b\d+\s*(working\s+)?(day|hour)s?\b|\d+\s*દિવસ/i;
const RULE = /\b(if|when|unless|over|above|below|more than|less than|exceeds?)\b|જો\s/i;
const MISSING = /\b(incomplete|missing|reject(ed)?|return(ed|s)?|back to|send back|otherwise|else|not satisfied|escalat\w*)\b|અધૂરા|પરત|નામંજૂર/i;
const APPROVE = /\b(approv\w*|sanction\w*|issues?|grants?|decides?)\b|મંજૂર|જારી/i;
const VAGUE = /\b(large|big|small|high|low|long|late|quickly|soon)\b/i;

const roleCount = (t: string) => new Set((t.match(ROLES) ?? []).map((r) => r.toLowerCase().replace(/s$/, ''))).size;

export type Question = { id: string; text: string; chips: string[]; answer: (a: string) => string; assume: string };

/** Up to 5 questions about gaps in the description, each with quick answers and the default used if skipped. */
export function questionsFor(t: string): Question[] {
  const q: Question[] = [];
  if (!APPROVE.test(t)) q.push({
    id: 'approve', text: 'Who gives the final approval?', chips: ['Section officer', 'Deputy commissioner', 'Registrar'],
    answer: (a) => `The ${a.toLowerCase()} gives the final approval.`, assume: 'The section officer gives the final approval.',
  });
  if (RULE.test(t) && !/\b(otherwise|else|if not|not met|or less|below|under)\b/i.test(t)) q.push({
    id: 'else', text: 'When a condition is not met, what happens?', chips: ['It skips that step', 'It goes back to the applicant', 'It is rejected'],
    answer: (a) => `When a condition is not met, ${a.charAt(0).toLowerCase() + a.slice(1)}.`, assume: 'When a condition is not met, the extra step is skipped.',
  });
  if (!MISSING.test(t)) q.push({
    id: 'missing', text: 'If documents are incomplete, what happens?', chips: ['Send back to the applicant', 'Reject the application', 'Clerk asks and waits'],
    answer: (a) => `If documents are incomplete: ${a.toLowerCase()}.`, assume: 'Incomplete applications go back to the applicant to fix.',
  });
  if (!TIME.test(t)) q.push({
    id: 'time', text: 'How long can each officer take?', chips: ['1 day', '2 days', '3 days', '7 days'],
    answer: (a) => `Each officer step must be done within ${a}.`, assume: 'Each officer step has a time limit of 2 days.',
  });
  const vague = t.match(VAGUE)?.[0];
  if (vague) q.push({
    id: 'vague', text: `You wrote "${vague}". What is the exact limit?`, chips: [],
    answer: (a) => `"${vague}" means ${a}.`, assume: `"${vague}" is left for the officer to judge.`,
  });
  if (roleCount(t) < 2) q.push({
    id: 'roles', text: 'Who else works on this?', chips: ['Clerk', 'Inspector', 'Section officer'],
    answer: (a) => `The ${a.toLowerCase()} also works on this application.`, assume: 'A clerk checks the application first.',
  });
  return q.slice(0, 5);
}
