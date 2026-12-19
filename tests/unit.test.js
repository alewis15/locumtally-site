'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Tax = require('../js/tax-math.js');
const Tables = require('../js/tax-tables.js');
const Quarterly = require('../js/quarterly-tax-math.js');
const NpPa = require('../js/np-pa-math.js');
const Sheet = require('../js/timesheet-math.js');
const LtMath = require('../js/lt-math.js');

function q(overrides) {
  return Quarterly.calculate(Object.assign({
    year: '2027', filingStatus: 'single', incomeMode: 'net', netProfit: '100000',
    w2Wages: '', withholding: '', statePct: ''
  }, overrides));
}

describe('tax tables', () => {
  it('uses the verified 2026 and 2027 wage bases and standard deductions', () => {
    assert.equal(Tables.yearTable(2026).wageBaseCents, 18450000);
    assert.equal(Tables.yearTable(2027).wageBaseCents, 19230000);
    assert.equal(Tables.yearTable(2026).standardDeductionCents.single, 1610000);
    assert.equal(Tables.yearTable(2026).standardDeductionCents.mfj, 3220000);
    assert.equal(Tables.yearTable(2026).standardDeductionCents.hoh, 2415000);
    assert.equal(Tables.yearTable(2027).standardDeductionCents.single, 1660000);
    assert.equal(Tables.yearTable(2027).standardDeductionCents.mfj, 3320000);
    assert.equal(Tables.yearTable(2027).standardDeductionCents.hoh, 2492500);
  });

  it('lists verified quarterly dates and the derived 2027 Q4 date', () => {
    assert.deepEqual(Tables.yearTable(2026).dueDates.map((d) => d.iso), ['2026-04-15', '2026-06-15', '2026-09-15', '2027-01-15']);
    assert.deepEqual(Tables.yearTable(2027).dueDates.map((d) => d.iso), ['2027-04-15', '2027-06-15', '2027-09-15', '2028-01-18']);
    assert.equal(Tables.yearTable(2027).dueDates[3].derived, true);
    assert.equal(Tables.yearTable(2026).dueDates[3].derived, false);
  });

  it('rejects an unsupported year', () => {
    assert.throws(() => Tables.yearTable(2025));
  });
});

describe('parsing and rounding', () => {
  it('parses money and rejects negatives and extra decimals', () => {
    assert.equal(Tax.parseCents('$1,200.50', { money: true }).cents, 120050);
    assert.equal(Tax.parseCents('').blank, true);
    assert.equal(Tax.parseCents('-1').ok, false);
    assert.equal(Tax.parseCents('1.234').ok, false);
    assert.equal(Tax.parseCents('abc').ok, false);
  });

  it('rounds half up', () => {
    assert.equal(Tax.roundDiv(1, 2), 1);
    assert.equal(Tax.roundDiv(1, 3), 0);
    assert.equal(Tax.roundDiv(2, 3), 1);
    assert.equal(Tax.fmtCents(1412955), '$14,129.55');
  });
});

describe('self-employment tax', () => {
  it('matches the 2027 worked example of $100,000 net profit', () => {
    const se = Tax.selfEmploymentTax(10000000, 0, 2027, 'single');
    assert.equal(se.seBaseCents, 9235000);
    assert.equal(se.socialSecurityCents, 1145140);
    assert.equal(se.medicareCents, 267815);
    assert.equal(se.seTaxCents, 1412955);
    assert.equal(se.halfSeDeductionCents, 706478);
    assert.equal(se.additionalMedicareCents, 0);
  });

  it('charges no SE tax when 92.35% of profit is under $400', () => {
    const under = Tax.selfEmploymentTax(43312, 0, 2026, 'single');
    assert.equal(Tax.seBaseCents(43312), 39999);
    assert.equal(under.applies, false);
    assert.equal(under.seTaxCents, 0);
    const at = Tax.selfEmploymentTax(43313, 0, 2026, 'single');
    assert.equal(at.seBaseCents, 40000);
    assert.equal(at.applies, true);
  });

  it('caps OASDI at the wage base and still charges Medicare', () => {
    const se = Tax.selfEmploymentTax(30000000, 0, 2026, 'single');
    assert.equal(se.seBaseCents, 27705000);
    assert.equal(se.socialSecurityCents, Tax.roundDiv(18450000 * 124, 1000));
    assert.equal(se.medicareCents, Tax.roundDiv(27705000 * 29, 1000));
    assert.equal(se.oasdiCapped, true);
  });

  it('reduces the OASDI cap when W-2 wages already use part of the wage base', () => {
    const se = Tax.selfEmploymentTax(10000000, 10000000, 2026, 'single');
    assert.equal(se.oasdiRoomCents, 8450000);
    assert.equal(se.socialSecurityCents, Tax.roundDiv(8450000 * 124, 1000));
    assert.equal(se.medicareCents, Tax.roundDiv(9235000 * 29, 1000));
  });

  it('charges no OASDI on SE income when W-2 wages already meet the wage base', () => {
    const se2026 = Tax.selfEmploymentTax(8000000, 18450000, 2026, 'single');
    assert.equal(se2026.socialSecurityCents, 0);
    assert.equal(se2026.medicareCents, Tax.roundDiv(Tax.seBaseCents(8000000) * 29, 1000));
    const se2027 = Tax.selfEmploymentTax(8000000, 20000000, 2027, 'single');
    assert.equal(se2027.oasdiRoomCents, 0);
    assert.equal(se2027.socialSecurityCents, 0);
  });

  it('uses the 2027 wage base rather than the 2026 base', () => {
    const se = Tax.selfEmploymentTax(25000000, 0, 2027, 'single');
    assert.equal(se.seBaseCents, 23087500);
    assert.equal(se.socialSecurityCents, Tax.roundDiv(19230000 * 124, 1000));
    assert.equal(se.oasdiCapped, true);
  });
});

describe('additional Medicare tax', () => {
  it('applies 0.9% above the single threshold after W-2 wages', () => {
    const se = Tax.selfEmploymentTax(5000000, 18000000, 2027, 'single');
    assert.equal(se.seBaseCents, 4617500);
    assert.equal(se.additionalMedicareOnWagesCents, 0);
    assert.equal(se.additionalMedicareOnSeCents, Tax.roundDiv((4617500 - 2000000) * 9, 1000));
  });

  it('uses the $250,000 married filing jointly threshold', () => {
    const se = Tax.selfEmploymentTax(10000000, 18000000, 2027, 'mfj');
    assert.equal(se.additionalMedicareCents, Tax.roundDiv((18000000 + 9235000 - 25000000) * 9, 1000));
  });

  it('credits employer withholding of 0.9% on W-2 wages over $200,000', () => {
    const se = Tax.selfEmploymentTax(0, 22000000, 2027, 'mfj');
    assert.equal(se.additionalMedicareOnWagesCents, 0);
    assert.equal(se.employerAdditionalMedicareWithheldCents, Tax.roundDiv(2000000 * 9, 1000));
  });
});

describe('income tax brackets', () => {
  it('taxes 2027 single income at the published bracket edges', () => {
    assert.equal(Tax.incomeTaxCents(1280000, 2027, 'single'), 128000);
    assert.equal(Tax.incomeTaxCents(1280001, 2027, 'single'), 128000);
    assert.equal(Tax.incomeTaxCents(5202500, 2027, 'single'), 128000 + Tax.roundDiv(3922500 * 120, 1000));
    assert.equal(Tax.incomeTaxCents(0, 2027, 'single'), 0);
  });

  it('matches the article income-tax figure for $76,335.22 of 2027 single taxable income', () => {
    assert.equal(Tax.incomeTaxCents(7633522, 2027, 'single'), 1133525);
  });

  it('uses married filing jointly and head of household brackets', () => {
    assert.equal(Tax.incomeTaxCents(2560000, 2027, 'mfj'), 256000);
    assert.equal(Tax.incomeTaxCents(1825000, 2027, 'hoh'), 182500);
    assert.equal(Tax.incomeTaxCents(1240000, 2026, 'single'), 124000);
  });
});

describe('quarterly calculator', () => {
  it('reproduces the 2027 single $100,000 demo estimate', () => {
    const out = q();
    assert.equal(out.ok, true);
    const r = out.result;
    assert.equal(r.se.seTaxCents, 1412955);
    assert.equal(r.se.halfSeDeductionCents, 706478);
    assert.equal(r.agiCents, 9293522);
    assert.equal(r.taxableIncomeCents, 7633522);
    assert.equal(r.federalIncomeTaxCents, 1133525);
    assert.equal(r.totalAnnualCents, 1133525 + 1412955);
    assert.equal(r.quarterlyCents, Tax.roundDiv(r.totalAnnualCents, 4));
    assert.equal(r.dueDates[3].iso, '2028-01-18');
  });

  it('subtracts business expenses from gross income', () => {
    const out = Quarterly.calculate({
      year: '2026', filingStatus: 'single', incomeMode: 'gross', gross: '120000', expenses: '20000',
      w2Wages: '', withholding: '', statePct: ''
    });
    assert.equal(out.ok, true);
    assert.equal(out.result.netProfitCents, 10000000);
    assert.equal(out.result.grossCents, 12000000);
  });

  it('adds a flat state percent of AGI and subtracts W-2 withholding', () => {
    const base = q().result;
    const out = q({ statePct: '5', withholding: '1000', w2Wages: '0' });
    assert.equal(out.result.stateTaxCents, Tax.roundDiv(base.agiCents * 500, 10000));
    assert.equal(out.result.remainingCents, base.totalAnnualCents + out.result.stateTaxCents - 100000);
  });

  it('includes W-2 wages in income tax and the OASDI cap', () => {
    const out = q({ year: '2026', incomeMode: 'gross', gross: '100000', expenses: '0', netProfit: '', w2Wages: '184500' });
    assert.equal(out.ok, true);
    assert.equal(out.result.se.socialSecurityCents, 0);
    assert.ok(out.result.federalIncomeTaxCents > q({ year: '2026', incomeMode: 'gross', gross: '100000', expenses: '0' }).result.federalIncomeTaxCents);
  });

  it('rejects expenses above gross, a missing year, and a state rate over 20%', () => {
    assert.equal(Quarterly.calculate({ year: '2027', filingStatus: 'single', incomeMode: 'gross', gross: '100', expenses: '200' }).ok, false);
    assert.equal(Quarterly.calculate({ year: '2025', filingStatus: 'single', incomeMode: 'net', netProfit: '100' }).ok, false);
    assert.equal(q({ statePct: '21' }).ok, false);
    assert.equal(q({ netProfit: '' }).ok, false);
  });

  it('sets the set-aside percent from remaining tax divided by 1099 gross', () => {
    const r = q({ incomeMode: 'gross', gross: '100000', expenses: '0' }).result;
    assert.equal(r.setAsideHundredths, Tax.roundDiv(r.remainingCents * 10000, 10000000));
  });

  it('returns zero remaining tax when withholding covers the estimate', () => {
    const r = q({ withholding: '999999' }).result;
    assert.equal(r.remainingCents, 0);
    assert.equal(r.quarterlyCents, 0);
  });
});

describe('NP and PA rate comparison', () => {
  const np = {
    year: '2026', role: 'np', mode: 'w2', salary: '210000', rate1099: '150', hoursPerWeek: '40', weeksOff: '6',
    health: '8000', retirementPct: '4', disability: '2000', malpractice: '3000', cme: '2500', otherBiz: '2000'
  };

  it('matches the CRNA calculator methodology on the published 2026 example, within one cent of hourly pay', () => {
    const exact = NpPa.calculate(np);
    const legacy = LtMath.w2To1099({
      salary: 210000, hoursPerWeek: 40, weeksOff: 6, health: 8000, retirementPct: 4, disability: 2000,
      malpractice: 3000, cme: 2500, otherBiz: 2000
    });
    assert.equal(exact.ok, true);
    assert.equal(exact.result.hoursHundredths, 184000);
    assert.ok(Math.abs(exact.result.hourlyCents / 100 - legacy.hourly) < 0.02);
    assert.ok(Math.abs(exact.result.w2ValueCents / 100 - legacy.w2Value) < 1);
  });

  it('round-trips the reverse mode close to the starting salary', () => {
    const forward = NpPa.calculate(np).result;
    const reverse = NpPa.calculate(Object.assign({}, np, { mode: '1099', rate1099: (forward.hourlyCents / 100).toFixed(2) }));
    assert.equal(reverse.ok, true);
    assert.ok(Math.abs(reverse.result.salaryCents - 21000000) < 200);
  });

  it('uses the 2027 wage base and NP defaults', () => {
    const d = NpPa.DEFAULTS.np;
    const out = NpPa.calculate(Object.assign({ year: '2027', role: 'np', mode: 'w2' }, d));
    assert.equal(out.ok, true);
    assert.equal(out.result.wageBaseCents, 19230000);
    assert.equal(NpPa.DEFAULTS.pa.salary, '133260');
    assert.equal(d.salary, '129210');
  });

  it('rejects impossible weeks off and a blank salary', () => {
    assert.equal(NpPa.calculate(Object.assign({}, np, { weeksOff: '52' })).ok, false);
    assert.equal(NpPa.calculate(Object.assign({}, np, { salary: '' })).ok, false);
    assert.equal(NpPa.calculate(Object.assign({}, np, { role: '' })).ok, false);
  });

  it('charges employee FICA with the wage-base cap', () => {
    assert.equal(Tax.employeeFicaCents(10000000, 2026), Tax.roundDiv(10000000 * 62, 1000) + Tax.roundDiv(10000000 * 145, 10000));
    const high = Tax.employeeFicaCents(30000000, 2026);
    assert.equal(high, Tax.roundDiv(18450000 * 62, 1000) + Tax.roundDiv(30000000 * 145, 10000));
  });
});

describe('timesheet hours', () => {
  it('computes a same-day shift after an unpaid break', () => {
    const row = Sheet.computeRow({ date: '2026-11-16', start: '07:00', end: '17:30', breakMin: '30', type: 'regular' });
    assert.equal(row.ok, true);
    assert.equal(row.overnight, false);
    assert.equal(row.worked, 600);
    assert.equal(Sheet.fmtHours(row.hoursHundredths), '10.00');
  });

  it('treats an end time earlier than the start as overnight', () => {
    const row = Sheet.computeRow({ date: '2026-11-24', start: '19:00', end: '07:30', breakMin: '30', type: 'regular', notes: 'Overnight' });
    assert.equal(row.ok, true);
    assert.equal(row.overnight, true);
    assert.equal(row.elapsed, 750);
    assert.equal(Sheet.fmtHours(row.hoursHundredths), '12.00');
  });

  it('treats equal start and end as 24 hours', () => {
    const row = Sheet.computeRow({ date: '2026-11-24', start: '07:00', end: '07:00', breakMin: '0', type: 'call' });
    assert.equal(row.elapsed, 1440);
    assert.equal(Sheet.fmtHours(row.hoursHundredths), '24.00');
  });

  it('accepts 12-hour clock times and rejects a break that consumes the shift', () => {
    const row = Sheet.computeRow({ date: '2026-11-16', start: '7:00 AM', end: '5:30 PM', breakMin: '30', type: 'regular' });
    assert.equal(Sheet.fmtHours(row.hoursHundredths), '10.00');
    const bad = Sheet.computeRow({ date: '2026-11-16', start: '07:00', end: '08:00', breakMin: '60', type: 'regular' });
    assert.equal(bad.ok, false);
  });

  it('rounds minute totals to hundredths of an hour, half up', () => {
    assert.equal(Sheet.hoursHundredths(1), 2);
    assert.equal(Sheet.hoursHundredths(20), 33);
    assert.equal(Sheet.fmtHours(Sheet.computeRow({ date: '2026-11-19', start: '21:40', end: '23:55', breakMin: '', type: 'call' }).hoursHundredths), '2.25');
  });

  it('totals the sample two-week sheet and groups Sunday-to-Saturday weeks', () => {
    const rows = [
      { date: '2026-11-16', start: '07:00', end: '17:30', breakMin: '30', type: 'regular' },
      { date: '2026-11-17', start: '07:00', end: '17:30', breakMin: '30', type: 'regular' },
      { date: '2026-11-18', start: '06:45', end: '15:15', breakMin: '30', type: 'regular' },
      { date: '2026-11-19', start: '21:40', end: '23:55', breakMin: '', type: 'call' },
      { date: '2026-11-20', start: '07:00', end: '19:00', breakMin: '45', type: 'regular' },
      { date: '2026-11-23', start: '07:00', end: '17:30', breakMin: '30', type: 'regular' },
      { date: '2026-11-24', start: '19:00', end: '07:30', breakMin: '30', type: 'overtime' },
      { date: '2026-11-26', start: '06:30', end: '14:45', breakMin: '15', type: 'regular' },
      { date: '2026-11-27', start: '10:15', end: '13:45', breakMin: '', type: 'call' },
      { date: '2026-11-28', start: '02:10', end: '03:40', breakMin: '', type: 'call' },
      { date: '2026-11-28', start: '07:00', end: '15:30', breakMin: '30', type: 'regular' }
    ];
    const sheet = Sheet.computeSheet({ rows });
    assert.equal(sheet.errors, 0);
    assert.equal(Sheet.fmtHours(sheet.totalHundredths), '84.50');
    assert.equal(sheet.weeks.length, 2);
    assert.equal(sheet.weeks[0].weekStart, '2026-11-15');
    assert.equal(Sheet.fmtHours(sheet.weeks[0].hoursHundredths), '41.50');
    assert.equal(Sheet.fmtHours(sheet.weeks[1].hoursHundredths), '43.00');
    assert.equal(Sheet.fmtHours(sheet.overtimeHundredths), '12.00');
    assert.equal(Sheet.fmtHours(sheet.callHundredths), '7.25');
  });

  it('keeps a Saturday overnight shift in the Saturday week', () => {
    assert.equal(Sheet.weekStartSunday('2026-11-21'), '2026-11-15');
    assert.equal(Sheet.weekStartSunday('2026-11-22'), '2026-11-22');
  });

  it('exports hours-only CSV with escaped notes and no dollar columns', () => {
    const csv = Sheet.buildCsv(
      { provider: 'Jordan Reyes', credential: 'CRNA', facility: 'Mercy Hospital', periodStart: '2026-11-15', periodEnd: '2026-11-16' },
      [{ date: '2026-11-16', start: '07:00', end: '17:30', breakMin: '30', type: 'regular', notes: 'Clinic, east wing' }]
    );
    assert.match(csv, /hours only/i);
    assert.match(csv, /"Clinic, east wing"/);
    assert.match(csv, /10\.00/);
    assert.equal(/\$|rate|amount/i.test(csv.split('\n').slice(10).join('\n')), false);
    assert.equal(Sheet.csvEscape('a "quote"'), '"a ""quote"""');
  });

  it('rejects an invalid date and a blank required time', () => {
    assert.equal(Sheet.computeRow({ date: '2026-02-30', start: '07:00', end: '15:00', type: 'regular' }).ok, false);
    assert.equal(Sheet.computeRow({ date: '2026-11-16', start: '', end: '15:00', type: 'regular' }).ok, false);
    assert.equal(Sheet.parseDate('2026-02-29'), null);
    assert.ok(Sheet.parseDate('2028-02-29'));
  });
});
