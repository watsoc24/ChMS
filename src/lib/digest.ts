// Monday-morning email: content and timing rules (pure, unit-tested).
import { fmtD, stOf, type Status } from './model';

export type DigestStep = { household_id: string; person: string; type: string; status: Status; due_on: string; ask: string; overdue: boolean };
export type DigestHousehold = { household_id: string; name: string; plan: string; next_touch_on: string | null; last_touch_on: string | null; state: 'due' | 'never' | 'stale' };
export type DigestStaff = { email: string; name: string; steps: DigestStep[]; households: DigestHousehold[] };
export type DigestData = { enabled: boolean; today: string; time_zone: string; staff: DigestStaff[] };

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Local weekday/hour/date in the church's time zone. */
export function localParts(now: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, weekday: 'short', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(x => [x.type, x.value]));
  return { weekday: p.weekday, hour: +p.hour, date: `${p.year}-${p.month}-${p.day}` };
}
/** True during 7:00–7:59 a.m. on Monday in `tz` (Vercel runs the job somewhere in that hour). */
export const isSendTime = (now: Date, tz = 'America/Chicago') => { const l = localParts(now, tz); return l.weekday === 'Mon' && l.hour === 7; };

export function buildEmail(s: DigestStaff, site: string, today: string) {
  const od = s.steps.filter(x => x.overdue).length;
  const first = s.name.split(' ')[0] || 'there';
  const link = (id: string) => `${site}/?h=${encodeURIComponent(id)}`;
  const subject = s.steps.length || s.households.length
    ? `Next Step this week: ${s.steps.length} follow-up${s.steps.length === 1 ? '' : 's'}${od ? ` (${od} overdue)` : ''}, ${s.households.length} household${s.households.length === 1 ? '' : 's'} to touch`
    : 'Next Step this week: all caught up';
  const touchLabel = (h: DigestHousehold) => h.state === 'due' ? `Touch due ${fmtD(h.next_touch_on)}` : h.state === 'never' ? 'Never contacted' : `Quiet since ${fmtD(h.last_touch_on)}`;
  const text = [
    `Good morning, ${first}. Here is your Next Step list for the week of ${fmtD(today)}.`, '',
    `FOLLOW-UPS DUE THIS WEEK (${s.steps.length})`,
    ...(s.steps.length ? s.steps.map(x => `- ${x.overdue ? 'OVERDUE ' : ''}${fmtD(x.due_on)}: ${x.person}, ${x.type}. ${stOf(x.status).todo}.${x.ask ? ` Ask: ${x.ask}.` : ''} ${link(x.household_id)}`) : ['- None.']), '',
    `HOUSEHOLDS TO TOUCH (${s.households.length})`,
    ...(s.households.length ? s.households.map(h => `- ${h.name}: ${touchLabel(h)}.${h.plan ? ` Plan: ${h.plan}.` : ''} ${link(h.household_id)}`) : ['- None.']), '',
    `Open Next Step: ${site}/`, 'You get this because you are on the Next Step pilot staff list.',
  ].join('\n');
  const row = (href: string, main: string, sub: string, red = false) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #dbe4de"><a href="${esc(href)}" style="color:#13201a;text-decoration:none;font-weight:700">${main}</a><br><span style="color:${red ? '#b42318' : '#566860'};font-size:14px">${sub}</span></td></tr>`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:560px;color:#13201a">
<div style="background:#1c4a39;color:#fff;padding:16px 18px;border-radius:12px 12px 0 0"><b style="font-size:20px">Next Step</b> <span style="background:#e8743b;border-radius:99px;padding:2px 8px;font-size:11px;font-weight:700">PILOT</span></div>
<div style="padding:16px 18px;border:1px solid #dbe4de;border-top:0;border-radius:0 0 12px 12px">
<p>Good morning, ${esc(first)}. Here is your list for the week of ${esc(fmtD(today))}.</p>
<h3 style="margin:18px 0 4px">Follow-ups due this week (${s.steps.length})</h3>
<table style="width:100%;border-collapse:collapse">${s.steps.map(x => row(link(x.household_id), esc(x.person) + ' · ' + esc(x.type),
  `${x.overdue ? 'Overdue · ' : ''}${esc(fmtD(x.due_on))} · ${esc(stOf(x.status).todo)}${x.ask ? ' · Ask: ' + esc(x.ask) : ''}`, x.overdue)).join('') || '<tr><td style="color:#566860">None.</td></tr>'}</table>
<h3 style="margin:18px 0 4px">Households to touch (${s.households.length})</h3>
<table style="width:100%;border-collapse:collapse">${s.households.map(h => row(link(h.household_id), esc(h.name), esc(touchLabel(h)) + (h.plan ? ' · ' + esc(h.plan) : ''))).join('') || '<tr><td style="color:#566860">None.</td></tr>'}</table>
<p style="margin-top:20px"><a href="${esc(site)}/" style="display:inline-block;background:#1c4a39;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:600">Open Next Step</a></p>
<p style="color:#566860;font-size:12px">You get this because you are on the Next Step pilot staff list.</p></div></div>`;
  return { subject, text, html };
}
