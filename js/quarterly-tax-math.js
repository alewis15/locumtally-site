/* Quarterly estimated-tax set-aside for 1099 clinicians. Pure math, integer cents. */
(function (root, factory) {
  'use strict';
  var tax = (typeof module === 'object' && module.exports) ? require('./tax-math.js') : root.LTTaxMath;
  var tables = (typeof module === 'object' && module.exports) ? require('./tax-tables.js') : root.LTTaxTables;
  var api = factory(tax, tables);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTQuarterlyTax = api;
})(typeof self !== 'undefined' ? self : this, function (M, Tables) {
  'use strict';

  var STATUSES = { single: true, mfj: true, hoh: true };
  var LIMITS = {
    gross: 1000000000,
    expenses: 1000000000,
    netProfit: 1000000000,
    w2Wages: 1000000000,
    withholding: 1000000000,
    statePctHundredths: 2000
  };

  function fieldError(parsed, blankMsg, maxCents, overMsg) {
    if (!parsed.ok) return parsed.err;
    if (parsed.blank) return blankMsg || '';
    if (maxCents != null && parsed.cents > maxCents) return overMsg;
    return '';
  }

  function validate(raw) {
    raw = raw || {};
    var errors = {};
    var year = Number(raw.year);
    if (year !== 2026 && year !== 2027) errors.year = 'Choose tax year 2026 or 2027.';
    var status = String(raw.filingStatus || '');
    if (!STATUSES[status]) errors.filingStatus = 'Choose a filing status.';
    var mode = raw.incomeMode === 'net' ? 'net' : 'gross';

    var gross = M.parseCents(raw.gross, { money: true });
    var expenses = M.parseCents(raw.expenses, { money: true });
    var net = M.parseCents(raw.netProfit, { money: true });
    var w2 = M.parseCents(raw.w2Wages, { money: true });
    var withheld = M.parseCents(raw.withholding, { money: true });
    var state = M.parseCents(raw.statePct, { money: false });

    if (mode === 'gross') {
      var gErr = fieldError(gross, 'Enter your 1099 gross income.', LIMITS.gross, 'That amount is too large.');
      if (gErr) errors.gross = gErr;
      if (!expenses.ok) errors.expenses = expenses.err;
      else if (!expenses.blank && expenses.cents > LIMITS.expenses) errors.expenses = 'That amount is too large.';
      if (!errors.gross && !errors.expenses && !gross.blank && !expenses.blank && expenses.cents > gross.cents) {
        errors.expenses = 'Business expenses cannot be more than 1099 gross income.';
      }
    } else {
      var nErr = fieldError(net, 'Enter your net 1099 profit.', LIMITS.netProfit, 'That amount is too large.');
      if (nErr) errors.netProfit = nErr;
    }
    if (!w2.ok) errors.w2Wages = w2.err;
    else if (!w2.blank && w2.cents > LIMITS.w2Wages) errors.w2Wages = 'That amount is too large.';
    if (!withheld.ok) errors.withholding = withheld.err;
    else if (!withheld.blank && withheld.cents > LIMITS.withholding) errors.withholding = 'That amount is too large.';
    if (!state.ok) errors.statePct = state.err;
    else if (!state.blank && state.cents > LIMITS.statePctHundredths) errors.statePct = 'Enter a state rate of 20% or less.';

    var ok = Object.keys(errors).length === 0;
    if (!ok) return { ok: false, errors: errors, values: null };

    var grossCents = mode === 'gross' ? gross.cents : 0;
    var expenseCents = mode === 'gross' ? (expenses.blank ? 0 : expenses.cents) : 0;
    var netCents = mode === 'gross' ? Math.max(0, grossCents - expenseCents) : net.cents;
    return {
      ok: true,
      errors: {},
      values: {
        year: year,
        filingStatus: status,
        incomeMode: mode,
        grossCents: mode === 'gross' ? grossCents : netCents,
        expensesCents: expenseCents,
        netProfitCents: netCents,
        w2WagesCents: w2.blank ? 0 : w2.cents,
        withholdingCents: withheld.blank ? 0 : withheld.cents,
        statePctHundredths: state.blank ? 0 : state.cents
      }
    };
  }

  function compute(v) {
    var table = Tables.yearTable(v.year);
    var se = M.selfEmploymentTax(v.netProfitCents, v.w2WagesCents, v.year, v.filingStatus);
    var agi = v.w2WagesCents + v.netProfitCents - se.halfSeDeductionCents;
    if (agi < 0) agi = 0;
    var std = table.standardDeductionCents[v.filingStatus];
    var taxable = Math.max(0, agi - std);
    var incomeTax = M.incomeTaxCents(taxable, v.year, v.filingStatus);
    var stateTax = v.statePctHundredths ? M.roundDiv(agi * v.statePctHundredths, 10000) : 0;
    var additionalRemaining = se.additionalMedicareCents - se.employerAdditionalMedicareWithheldCents;
    var federal = incomeTax + se.seTaxCents + additionalRemaining;
    var total = federal + stateTax;
    var remaining = total - v.withholdingCents;
    if (remaining < 0) remaining = 0;
    var quarterly = M.roundDiv(remaining, 4);
    var denom = v.grossCents > 0 ? v.grossCents : v.netProfitCents;
    var setAsideHundredths = denom > 0 ? M.roundDiv(remaining * 10000, denom) : 0;
    return {
      year: v.year,
      filingStatus: v.filingStatus,
      incomeMode: v.incomeMode,
      grossCents: v.grossCents,
      expensesCents: v.expensesCents,
      netProfitCents: v.netProfitCents,
      w2WagesCents: v.w2WagesCents,
      withholdingCents: v.withholdingCents,
      statePctHundredths: v.statePctHundredths,
      se: se,
      agiCents: agi,
      standardDeductionCents: std,
      taxableIncomeCents: taxable,
      federalIncomeTaxCents: incomeTax,
      stateTaxCents: stateTax,
      additionalMedicareRemainingCents: additionalRemaining,
      federalTaxCents: federal,
      totalAnnualCents: total,
      remainingCents: remaining,
      quarterlyCents: quarterly,
      setAsideHundredths: setAsideHundredths,
      dueDates: table.dueDates,
      wageBaseCents: table.wageBaseCents,
      underThousand: remaining > 0 && remaining < 100000
    };
  }

  function calculate(raw) {
    var v = validate(raw);
    if (!v.ok) return { ok: false, errors: v.errors, result: null };
    return { ok: true, errors: {}, result: compute(v.values) };
  }

  return { LIMITS: LIMITS, validate: validate, compute: compute, calculate: calculate };
});
