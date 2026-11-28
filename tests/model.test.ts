import { describe, expect, it } from 'vitest';
import {
  addDays, daysBetween, dueFor, fiscalQuarter, fiscalYearQuarters, isOverdue, median, scorecard, statusOn, stOf, touchState,
  type Status, type Step,
} from '@/lib/model';

describe('bonefish follow-up date rules', () => {
  const from = '2026-11-28';
  it('Engage: make the ask within 3 days', () => {
    expect(dueFor('engage', from)).toBe('2026-12-01');
    expect(stOf('engage').todo).toBe('Make the ask');
  });
  it('Set: follow up on the ask within 7 days', () => {
    expect(dueFor('set', from)).toBe('2026-12-05');
    expect(stOf('set').todo).toBe('Follow up on the ask');
  });
  it('Land: 30-day check', () => {
    expect(dueFor('land', from)).toBe('2026-12-28');
    expect(stOf('land').todo).toBe('30-day check: does someone know their name?');
  });
  it('Landed and Lost have no follow-up date', () => {
    expect(dueFor('done', from)).toBeNull();
    expect(dueFor('lost', from)).toBeNull();
  });
  it('crosses month, year and leap-day boundaries', () => {
    expect(dueFor('engage', '2026-12-30')).toBe('2027-01-02');
    expect(dueFor('set', '2028-02-25')).toBe('2028-03-03');
    expect(dueFor('engage', '2028-02-27')).toBe('2028-03-01');
    expect(dueFor('land', '2027-01-31')).toBe('2027-03-02');
  });
  it('is not thrown off by daylight-saving changes', () => {
    expect(dueFor('engage', '2027-03-13')).toBe('2027-03-16'); // US spring forward 2027-03-14
    expect(dueFor('set', '2026-11-01')).toBe('2026-11-08');    // fall back
    expect(addDays('2027-03-14', 1)).toBe('2027-03-15');
    expect(daysBetween('2027-03-13', '2027-03-16')).toBe(3);
  });
  it('overdue means an open step whose date is before today', () => {
    const t = '2026-11-28';
    expect(isOverdue({ status: 'set', due_on: '2026-11-27' }, t)).toBe(true);
    expect(isOverdue({ status: 'set', due_on: '2026-11-28' }, t)).toBe(false);
    expect(isOverdue({ status: 'done', due_on: '2026-11-01' }, t)).toBe(false);
    expect(isOverdue({ status: 'engage', due_on: null }, t)).toBe(false);
  });
});

describe('fiscal year (July–June)', () => {
  it('labels quarters', () => {
    expect(fiscalQuarter('2026-07-01')).toMatchObject({ label: 'Q1 FY27', start: '2026-07-01', end: '2026-09-30' });
    expect(fiscalQuarter('2026-11-28')).toMatchObject({ label: 'Q2 FY27', start: '2026-10-01', end: '2026-12-31' });
    expect(fiscalQuarter('2027-02-14')).toMatchObject({ label: 'Q3 FY27', start: '2027-01-01', end: '2027-03-31' });
    expect(fiscalQuarter('2027-06-30')).toMatchObject({ label: 'Q4 FY27', start: '2027-04-01', end: '2027-06-30' });
  });
  it('lists the four quarters of the year from any quarter', () => {
    for (const d of ['2026-08-01', '2026-12-31', '2027-04-02', '2027-06-30']) {
      expect(fiscalYearQuarters(d).map(q => q.label)).toEqual(['Q1 FY27', 'Q2 FY27', 'Q3 FY27', 'Q4 FY27']);
    }
  });
});

describe('household touch state', () => {
  const t = '2026-11-28';
  it('due when the next touch date has arrived', () => expect(touchState({ next_touch_on: '2026-11-28', last_touch_on: '2026-11-20' }, t)).toBe('due'));
  it('never contacted', () => expect(touchState({ next_touch_on: null, last_touch_on: null }, t)).toBe('never'));
  it('quiet after more than 30 days', () => {
    expect(touchState({ next_touch_on: null, last_touch_on: '2026-10-29' }, t)).toBe('ok');
    expect(touchState({ next_touch_on: null, last_touch_on: '2026-10-28' }, t)).toBe('stale');
  });
});

const step = (log: [Status, string, Status | null][], extra: Partial<Step> = {}): Step => ({
  id: Math.random().toString(36), person_id: 'p', type_id: 't', source_id: null, owner_id: null,
  status: log[log.length - 1][0], is_primary: false, ask: '', due_on: null, created_at: log[0][1] + 'T10:00:00Z',
  log: log.map(([st, d, from]) => ({ st, d, from })), ...extra,
});

describe('status history', () => {
  it('reports status at the end of a day', () => {
    const s = step([['engage', '2026-10-01', null], ['set', '2026-10-03', 'engage'], ['lost', '2026-10-20', 'set']]);
    expect(statusOn(s, '2026-09-30')).toBeNull();
    expect(statusOn(s, '2026-10-03')).toBe('set');
    expect(statusOn(s, '2026-12-01')).toBe('lost');
  });
});

describe('pilot scorecard', () => {
  const start = '2026-10-01', t = '2026-11-28';
  const steps = [
    step([['engage', '2026-10-01', null], ['set', '2026-10-05', 'engage'], ['land', '2026-10-10', 'set'], ['done', '2026-11-10', 'land']], { log_seconds: 20 }), // ask in 4d, landed
    step([['engage', '2026-10-02', null], ['set', '2026-10-20', 'engage']], { log_seconds: 40 }),       // ask in 18d
    step([['engage', '2026-10-03', null], ['lost', '2026-10-15', 'engage']], { log_seconds: 25 }),      // never asked, lost at Engage
    step([['engage', '2026-11-25', null]]),                                                             // too new to judge
    step([['engage', '2026-09-01', null], ['set', '2026-09-02', 'engage']]),                            // before pilot
  ];
  const sc = scorecard(steps, start, t);
  it('counts interests since pilot start', () => expect(sc.interests).toBe(4));
  it('ask within 7 days excludes interests younger than 7 days', () => expect(sc.askIn7).toEqual({ n: 1, of: 3 }));
  it('asks landed at 30 days', () => expect(sc.landed30).toEqual({ n: 1, taking: 1, of: 2 }));
  it('where steps were lost', () => expect(sc.lostFrom).toEqual({ Engage: 1 }));
  it('median time to log interest', () => expect(sc.medianLogSeconds).toBe(25));
  it('median handles even counts and empty', () => { expect(median([10, 20])).toBe(15); expect(median([])).toBeNull(); });
});
