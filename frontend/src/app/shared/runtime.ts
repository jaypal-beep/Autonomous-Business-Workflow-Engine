// Small helpers shared by My tasks, a task, and Citizen services.

const ROLE_COLORS = ['#7a5cff', '#2f7bf6', '#f08a24', '#e5508f', '#13a89e', '#22a35a', '#8a5a2b'];

/** A steady colour per role, so "Clerk" looks the same on every screen. */
export function roleColor(role: string | null | undefined): string {
  if (!role) return '#5b6478';
  const fixed: Record<string, string> = { APPLICANT: '#7a5cff', CLERK: '#2f7bf6', HEALTH_INSPECTOR: '#f08a24', FIRE_OFFICER: '#e5508f',
    SECTION_OFFICER: '#13a89e', DEPUTY_COMMISSIONER: '#22a35a', JUNIOR_ENGINEER: '#8a5a2b' };
  if (fixed[role]) return fixed[role];
  let h = 0;
  for (const c of role) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ROLE_COLORS[h % ROLE_COLORS.length];
}

export type Left = { text: string; tone: 'bad' | 'warn' | 'ok' | 'none'; pct: number };

/** Time left before a step's limit (SRS FR-010.2 SLA countdown), with how much of the window is used. */
export function timeLeft(dueAt: string | null, createdAt: string | null, now = Date.now()): Left {
  if (!dueAt) return { text: 'No time limit', tone: 'none', pct: 0 };
  const due = new Date(dueAt).getTime(), ms = due - now, h = Math.abs(ms) / 3600_000;
  const span = createdAt ? Math.max(1, due - new Date(createdAt).getTime()) : 0;
  const pct = span ? Math.min(100, Math.max(0, ((now - new Date(createdAt!).getTime()) / span) * 100)) : 0;
  const amount = h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 24 ? `${Math.round(h)} h` : `${Math.round(h / 24)} ${Math.round(h / 24) === 1 ? 'day' : 'days'}`;
  if (ms < 0) return { text: `Overdue ${amount}`, tone: 'bad', pct: 100 };
  return { text: `${amount} left`, tone: h < 24 ? 'warn' : 'ok', pct };
}

/** Sort key: overdue first, then the least time left; no limit last. */
export const urgency = (dueAt: string | null) => (dueAt ? new Date(dueAt).getTime() : Number.MAX_SAFE_INTEGER);
