/* Locum Tally hourly-to-annual pay calculator: pure math. No DOM, no network.
   Runs in the browser (window.LTPayMath) and in Node (module.exports) so the same code is tested.
   Exactness: every input is parsed to integer hundredths (dollars -> cents; hours, shifts and weeks -> hundredths)
   and all arithmetic is done with BigInt fractions. Each figure is rounded to the cent exactly once, half up, from the
   exact value. Nothing is rounded in between. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTPayMath = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TAX_YEAR = 2026;
  var SS_WAGE_BASE_CENTS = 18450000;   // $184,500 (IRS: Self-employment tax; 2026 Schedule SE line 7)
  var SE_FACTOR_NUM = 9235n, SE_FACTOR_DEN = 10000n; // 92.35%
  var SS_RATE_NUM = 124n, MED_RATE_NUM = 29n, RATE_DEN = 1000n; // 12.4% and 2.9%
  var SE_MIN_CENTS = 40000;            // $400 (2026 Schedule SE line 4c)
  var WEEKS_IN_YEAR = 52n, MONTHS_IN_YEAR = 12n;
  var LONG_WEEK_HOURS = 80;            // soft heads-up only

  var LIMITS = {
    rate: { max: 5000 }, hoursPerShift: { max: 24 }, shiftsPerWeek: { max: 7 }, weeksWorked: { max: 52 },
    extra: { max: 1000000 }, expenses: { max: 10000000 }
  };
  var LABELS = {
    rate: 'hourly rate', hoursPerShift: 'hours per shift', shiftsPerWeek: 'shifts per week', weeksWorked: 'weeks worked',
    extra: 'call or stipend amount', expenses: 'business expenses'
  };
  var REQUIRED = { rate: true, hoursPerShift: true, shiftsPerWeek: true, weeksWorked: true, extra: false, expenses: false };

  function commas(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  /* ---------- parsing ---------- */
  // Text -> integer hundredths (BigInt). Allows "$", thousands commas, up to 2 decimals. Never rounds the input.
  function parseHundredths(text, opts) {
    opts = opts || {};
    var t = String(text == null ? '' : text).trim();
    if (t === '') return { ok: true, blank: true, units: 0n };
    if (opts.money && t.charAt(0) === '$') t = t.slice(1).trim();
    if (/^[-\u2212\u2013]/.test(t)) return { ok: false, err: "Can't be negative." };
    var m = /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d*))?$/.exec(t);
    if (!m || (m[1] === undefined && (m[2] === undefined || m[2] === ''))) {
      return { ok: false, err: opts.money ? 'Enter a dollar amount, like 175 or 175.50.' : 'Enter a number, like 10 or 4.5.' };
    }
    var frac = m[2] || '';
    if (frac.length > 2) return { ok: false, err: 'Use up to 2 decimal places.' };
    var whole = (m[1] || '0').replace(/,/g, '');
    var units = BigInt(whole) * 100n + BigInt((frac + '00').slice(0, 2));
    return { ok: true, blank: false, units: units };
  }

  function overMaxMessage(field) {
    switch (field) {
      case 'rate': return 'That is more than $5,000 an hour. Check that this is an hourly rate.';
      case 'hoursPerShift': return 'A shift can\u2019t be more than 24 hours.';
      case 'shiftsPerWeek': return 'Enter 7 or fewer shifts per week.';
      case 'weeksWorked': return 'A year has 52 weeks. Enter 52 or fewer.';
      case 'extra': return 'That is more than $1,000,000. Check the amount and the \u201cper\u201d choice.';
      case 'expenses': return 'That is more than $10,000,000 a year. Check the amount.';
    }
    return 'That number is too large.';
  }
  function blankMessage(field) {
    switch (field) {
      case 'rate': return 'Enter your hourly rate, like 150.';
      case 'hoursPerShift': return 'Enter the hours in a shift, like 10.';
      case 'shiftsPerWeek': return 'Enter how many shifts you work a week, like 4.';
      case 'weeksWorked': return 'Enter how many weeks you work in a year, like 46.';
    }
    return 'Enter a value.';
  }

  /* validate(raw) -> { ok, errors: {field: message}, values, warnings: [] }
     raw: { rate, hoursPerShift, shiftsPerWeek, weeksWorked, extra, extraPer, includeTax, expenses } (strings / bool) */
  function validate(raw) {
    raw = raw || {};
    var errors = {}, values = {}, warnings = [];
    Object.keys(LIMITS).forEach(function (f) {
      var needed = REQUIRED[f];
      if (f === 'expenses' && !raw.includeTax) { values[f] = 0n; return; }
      var r = parseHundredths(raw[f], { money: f === 'rate' || f === 'extra' || f === 'expenses' });
      if (!r.ok) { errors[f] = r.err; return; }
      if (r.blank) {
        if (needed) { errors[f] = blankMessage(f); return; }
        values[f] = 0n; return;
      }
      if (r.units > BigInt(LIMITS[f].max) * 100n) { errors[f] = overMaxMessage(f); return; }
      values[f] = r.units;
    });
    var per = raw.extraPer == null || raw.extraPer === '' ? 'week' : String(raw.extraPer);
    if (per !== 'week' && per !== 'shift' && per !== 'year') errors.extraPer = 'Choose week, shift or year.';
    values.extraPer = per;
    values.includeTax = !!raw.includeTax;
    var ok = Object.keys(errors).length === 0;
    if (ok && values.hoursPerShift * values.shiftsPerWeek > BigInt(LONG_WEEK_HOURS) * 10000n) {
      warnings.push('That works out to more than ' + LONG_WEEK_HOURS + ' hours a week on average. Double-check the hours and shifts.');
    }
    return { ok: ok, errors: errors, values: ok ? values : null, warnings: warnings };
  }

  /* ---------- exact rounding ---------- */
  // round(n / d) half up, for n >= 0 and d > 0 (BigInt). Returns a JS Number of cents.
  function roundDiv(n, d) { return Number((2n * n + d) / (2n * d)); }

  /* compute(values) -> figures in cents (integers), each rounded once, half up, from the exact value.
     values: output of validate().values. Annual exact value A is kept as the fraction annualNum / 10^6 (cents). */
  function compute(v) {
    var D = 1000000n; // annual cents = annualNum / D
    var c = v.rate, h = v.hoursPerShift, s = v.shiftsPerWeek, w = v.weeksWorked, e = v.extra;
    var workNum = c * h * s * w;
    var extraNum = v.extraPer === 'week' ? e * w * 10000n
      : v.extraPer === 'shift' ? e * s * w * 100n
        : e * D;
    var annualNum = workNum + extraNum;
    var shiftsNum = s * w;   // total shifts = shiftsNum / 10^4
    var hoursNum = h * s * w; // total hours = hoursNum / 10^6
    var out = {
      annual: roundDiv(annualNum, D),
      monthly: roundDiv(annualNum, D * MONTHS_IN_YEAR),
      weekly52: roundDiv(annualNum, D * WEEKS_IN_YEAR),
      perWorkedWeek: w === 0n ? null : roundDiv(annualNum * 100n, D * w),
      perShift: null,
      totalShiftsHundredths: Number(roundDiv(shiftsNum, 100n)),
      totalHoursHundredths: Number(roundDiv(hoursNum, 10000n)),
      tax: null
    };
    // per shift: annual cents / (shiftsNum / 10^4) = annualNum * 10^4 / (D * shiftsNum) = annualNum / (100 * shiftsNum)
    if (shiftsNum !== 0n) out.perShift = roundDiv(annualNum, 100n * shiftsNum);
    if (v.includeTax) out.tax = computeSeTax(annualNum, D, v.expenses);
    return out;
  }

  // Self-employment tax on net profit (annual gross minus business expenses). Mirrors 2026 Schedule SE lines 3-12 for a
  // person with no other wages: 4a = net x 92.35%; under $400 -> no SE tax; 12.4% up to $184,500; 2.9% on all of it.
  function computeSeTax(annualNum, D, expensesCents) {
    var netNum = annualNum - expensesCents * D;  // cents x D
    if (netNum < 0n) netNum = 0n;
    var BASE_DEN = D * SE_FACTOR_DEN;             // base cents = baseNum / BASE_DEN
    var baseNum = netNum * SE_FACTOR_NUM;
    var res = { netProfit: roundDiv(netNum, D), seBase: roundDiv(baseNum, BASE_DEN), applies: true,
      socialSecurity: 0, medicare: 0, total: 0, monthly: 0, pctOfNetTenths: null, cappedAtWageBase: false };
    if (baseNum < BigInt(SE_MIN_CENTS) * BASE_DEN) {   // line 4c < $400: no SE tax
      res.applies = false;
      res.pctOfNetTenths = netNum === 0n ? null : 0;
      return res;
    }
    var capNum = BigInt(SS_WAGE_BASE_CENTS) * BASE_DEN;
    var ssBase = baseNum < capNum ? baseNum : capNum;
    res.cappedAtWageBase = baseNum > capNum;
    var taxDen = BASE_DEN * RATE_DEN;
    var ssNum = ssBase * SS_RATE_NUM, medNum = baseNum * MED_RATE_NUM;
    res.socialSecurity = roundDiv(ssNum, taxDen);
    res.medicare = roundDiv(medNum, taxDen);
    res.total = roundDiv(ssNum + medNum, taxDen);
    res.monthly = roundDiv(ssNum + medNum, taxDen * MONTHS_IN_YEAR);
    // percent of net profit with one decimal: total / net x 1000, rounded half up
    res.pctOfNetTenths = netNum === 0n ? null : roundDiv((ssNum + medNum) * 1000n * D, taxDen * netNum);
    return res;
  }

  /* ---------- formatting (display only) ---------- */
  function fmtCents(cents) {
    var neg = cents < 0, c = Math.abs(cents);
    var dollars = Math.floor(c / 100), rem = c % 100;
    return (neg ? '-' : '') + '$' + commas(String(dollars)) + '.' + (rem < 10 ? '0' : '') + rem;
  }
  function fmtHundredths(n) { // hours / shifts: up to 2 decimals, no trailing zeros
    var whole = Math.floor(n / 100), frac = n % 100;
    var s = commas(String(whole));
    if (frac) s += '.' + (frac < 10 ? '0' : '') + frac;
    return s.replace(/(\.\d)0$/, '$1');
  }
  function fmtPctTenths(n) { return Math.floor(n / 10) + '.' + (n % 10) + '%'; }

  /* calculate(raw) -> { ok, errors, warnings, result } convenience used by the page */
  function calculate(raw) {
    var v = validate(raw);
    if (!v.ok) return { ok: false, errors: v.errors, warnings: [], result: null };
    return { ok: true, errors: {}, warnings: v.warnings, result: compute(v.values) };
  }

  return {
    TAX_YEAR: TAX_YEAR, SS_WAGE_BASE_CENTS: SS_WAGE_BASE_CENTS, LIMITS: LIMITS,
    parseHundredths: parseHundredths, validate: validate, compute: compute, calculate: calculate,
    fmtCents: fmtCents, fmtHundredths: fmtHundredths, fmtPctTenths: fmtPctTenths
  };
});
