import { describe, expect, it } from 'vitest';
import { buildEmail, isSendTime, localParts, type DigestStaff } from '@/lib/digest';

describe('Monday 7 a.m. Central send window', () => {
  it('winter (CST, UTC-6): sends in the 13:00 UTC run only', () => {
    expect(isSendTime(new Date('2026-11-30T12:30:00Z'))).toBe(false); // 6:30 CST
    expect(isSendTime(new Date('2026-11-30T13:45:00Z'))).toBe(true);  // 7:45 CST
  });
  it('summer (CDT, UTC-5): sends in the 12:00 UTC run only', () => {
    expect(isSendTime(new Date('2027-06-07T12:10:00Z'))).toBe(true);  // 7:10 CDT
    expect(isSendTime(new Date('2027-06-07T13:10:00Z'))).toBe(false); // 8:10 CDT
  });
  it('never on other days', () => expect(isSendTime(new Date('2026-12-01T13:30:00Z'))).toBe(false));
  it('uses the local date as the week key', () => expect(localParts(new Date('2026-11-30T13:30:00Z'), 'America/Chicago').date).toBe('2026-11-30'));
});

describe('weekly email content', () => {
  const s: DigestStaff = {
    email: 'dan@example.org', name: 'Dan Rivera',
    steps: [
      { household_id: 'h1', person: 'Ann <Test>', type: 'Baptism', status: 'set', due_on: '2026-11-25', ask: 'Coffee', overdue: true },
      { household_id: 'h2', person: 'Bo Two', type: 'Serving', status: 'engage', due_on: '2026-12-02', ask: '', overdue: false },
    ],
    households: [{ household_id: 'h3', name: 'Three, Cy', plan: '', next_touch_on: null, last_touch_on: null, state: 'never' }],
  };
  const m = buildEmail(s, 'https://ns.example', '2026-11-30');
  it('summarizes counts in the subject', () => expect(m.subject).toBe('Next Step this week: 2 follow-ups (1 overdue), 1 household to touch'));
  it('links each item to its household in the app', () => {
    expect(m.text).toContain('https://ns.example/?h=h1');
    expect(m.html).toContain('href="https://ns.example/?h=h3"');
  });
  it('lists overdue first-class and escapes names', () => {
    expect(m.text).toContain('OVERDUE');
    expect(m.html).toContain('Ann &lt;Test&gt;');
    expect(m.html).not.toContain('<Test>');
  });
  it('says all caught up when empty', () => expect(buildEmail({ ...s, steps: [], households: [] }, 'x', '2026-11-30').subject).toBe('Next Step this week: all caught up'));
});
