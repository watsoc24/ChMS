import { describe, expect, it } from 'vitest';
import { autoName, buildImport, DEFAULT_SKIP, matchColumns, normDate, parseCSV, roleOf } from '@/lib/f1';

const CSV = `Household ID,Individual ID,Household Position,First Name,Goes By,Last Name,Birth Date,Status,Email,Mobile Phone,Home Phone,Address,City,State,Zip
101,1,Head,Robert,Bob,Sample,3/4/1970,Member,bob@example.com,555-0100,555-0199,1 Test St,Springfield,IL,62701
101,2,Spouse,Alice,,Sample,1972-05-06,Member,alice@example.com,,,1 Test St,Springfield,IL,62701
101,3,Child,Tim,,Sample,1/2/2015,Attender,,,,1 Test St,Springfield,IL,62701
102,4,Head,"Jo, Jr.",,Example,,Inactive Member,,,,,,,
103,5,Head,Ann,,Moved Person,,Moved,,,,,,,
104,6,Head,Cal,,Third,,Deceased,,,,,,,
105,7,Head,Dee,,Fourth,,Visitor,dee@example.com,,,9 Elm,Austin,TX,78701`;

describe('Fellowship One CSV', () => {
  const rows = parseCSV(CSV), headers = rows[0];
  it('parses quotes and commas', () => expect(rows[4][3]).toBe('Jo, Jr.'));
  it('auto-matches every expected column', () => {
    const m = matchColumns(headers);
    expect(m).toMatchObject({ hhid: 0, pid: 1, pos: 2, first: 3, goes: 4, last: 5, dob: 6, status: 7, email: 8, mobile: 9, phone: 10, addr: 11, city: 12, state: 13, zip: 14 });
  });
  it('groups by Household ID, skips Inactive/Deceased/Moved, prefers Goes By', () => {
    const r = buildImport(rows.slice(1), matchColumns(headers), { skip: DEFAULT_SKIP, service: '' });
    expect(r.skipped).toBe(3);
    expect(r.households.map(h => h.f1_household_id)).toEqual(['101', '105']);
    const h = r.households[0];
    expect(h.people.map(p => [p.first_name, p.role, p.f1_person_id])).toEqual([['Bob', 'Head', '1'], ['Alice', 'Spouse', '2'], ['Tim', 'Child', '3']]);
    expect(h.name).toBe('Sample, Bob & Alice');
    expect(h.address).toBe('1 Test St, Springfield, IL 62701');
    expect(h.phone).toBe('555-0199');
    expect(h.people[0].phone).toBe('555-0100');
    expect(h.people[0].birth_date).toBe('1970-03-04');
  });
  it('lets the admin fix a column match', () => {
    const m = { ...matchColumns(headers), goes: null };
    const r = buildImport(rows.slice(1), m, { skip: DEFAULT_SKIP, service: 'Online' });
    expect(r.households[0].people[0].first_name).toBe('Robert');
    expect(r.households[0].service).toBe('Online');
  });
  it('falls back to last name + address when Household ID is not mapped', () => {
    const m = { ...matchColumns(headers), hhid: null };
    const r = buildImport(rows.slice(1), m, { skip: DEFAULT_SKIP, service: '' });
    expect(r.households[0].f1_household_id).toBe('k:sample|1 test st');
  });
  it('normalizes dates and roles', () => {
    expect(normDate('03/04/70', new Date('2026-01-01'))).toBe('1970-03-04');
    expect(normDate('03/04/20', new Date('2026-01-01'))).toBe('2020-03-04');
    expect(normDate('')).toBe('');
    expect(roleOf('Husband', '')).toBe('Spouse');
    expect(roleOf('', '2015-01-01')).toBe('Child');
    expect(roleOf('', '')).toBe('Adult');
    expect(autoName([{ role: 'Adult', first_name: 'Sol', last_name: 'Solo', birth_date: '' }])).toBe('Solo, Sol');
  });
  it('reads tab-separated exports too', () => {
    expect(parseCSV('A\tB\n1\t2')).toEqual([['A', 'B'], ['1', '2']]);
  });
});
