/**
 * Every kind of question a form can ask. The API keeps number, date and Yes/No as typed values (rules can compare
 * them); every other type is kept as text, so these formats are checked here, before the answer is sent.
 */
export type FieldType = { v: string; l: string; group: string; icon: string; hint: string };

export const FIELD_TYPES: FieldType[] = [
  { v: 'text', l: 'Short text', group: 'Text', icon: 'edit', hint: 'Type here' },
  { v: 'textarea', l: 'Long text', group: 'Text', icon: 'edit', hint: 'Type here' },
  { v: 'email', l: 'Email', group: 'Text', icon: 'chat', hint: 'name@example.com' },
  { v: 'phone', l: 'Mobile number', group: 'Text', icon: 'bell', hint: '10-digit mobile number' },
  { v: 'pincode', l: 'PIN code', group: 'Text', icon: 'globe', hint: '6-digit PIN code' },
  { v: 'number', l: 'Number', group: 'Numbers and dates', icon: 'steps', hint: '0' },
  { v: 'date', l: 'Date', group: 'Numbers and dates', icon: 'calendar', hint: 'dd-mm-yyyy' },
  { v: 'boolean', l: 'Yes / No', group: 'Decisions', icon: 'check', hint: '' },
  { v: 'checkbox', l: 'Tick to confirm', group: 'Decisions', icon: 'check', hint: '' },
  { v: 'file', l: 'Document', group: 'Documents', icon: 'download', hint: 'Document number or reference' },
];
/** Types the AI may have produced that the picker does not offer for new fields. */
const LEGACY: Record<string, FieldType> = {
  select: { v: 'select', l: 'Choice', group: 'Other', icon: 'chevron', hint: 'Choose' },
};

export const fieldType = (t: string | null | undefined): FieldType =>
  FIELD_TYPES.find((x) => x.v === (t ?? 'text')) ?? LEGACY[t ?? ''] ?? { v: t ?? 'text', l: t ?? 'Text', group: 'Other', icon: 'edit', hint: 'Type here' };

/** The picker's groups, in order; a field's own unusual type is kept as an extra option. */
export function typeGroups(current: string | null | undefined) {
  const list = [...FIELD_TYPES];
  if (current && !list.some((x) => x.v === current)) list.push(fieldType(current));
  const groups: { name: string; types: FieldType[] }[] = [];
  for (const t of list) {
    const g = groups.find((x) => x.name === t.group);
    if (g) g.types.push(t); else groups.push({ name: t.group, types: [t] });
  }
  return groups;
}

/** A problem with the format of an answer, or null. Empty answers are the "required" check's job. */
export function formatProblem(type: string | null | undefined, value: unknown): string | null {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') return null;
  const s = String(value).trim();
  if (!s) return null;
  switch (type) {
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? null : 'Enter an email like name@example.com.';
    case 'phone': return /^[6-9]\d{9}$/.test(s.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '')) ? null : 'Enter a 10-digit mobile number.';
    case 'pincode': return /^[1-9]\d{5}$/.test(s) ? null : 'Enter a 6-digit PIN code.';
    case 'number': return /^-?\d+(\.\d+)?$/.test(s) ? null : 'Enter a number.';
    case 'textarea': return s.length > 2000 ? 'Keep it under 2,000 characters.' : null;
    default: return s.length > 2000 ? 'Keep it under 2,000 characters.' : null;
  }
}
