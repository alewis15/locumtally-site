/* Locum Tally federal tax math for 2026 and 2027. Pure functions, integer cents, no DOM.
   Rounding: each published figure is rounded half up to the cent from the exact value. */
(function (root, factory) {
  'use strict';
  var tables = (typeof module === 'object' && module.exports) ? require('./tax-tables.js') : root.LTTaxTables;
  var api = factory(tables);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTTaxMath = api;
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';

  var S = T.STATUTORY;

  function roundDiv(n, d) {
    if (d <= 0) throw new Error('divisor');
    if (n < 0) return -roundDiv(-n, d);
    return Math.floor((2 * n + d) / (2 * d));
  }

  function commas(s) { return String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function parseCents(text, opts) {
    opts = opts || {};
    var t = String(text == null ? '' : text).trim();
    if (t === '') return { ok: true, blank: true, cents: 0 };
    if (opts.money && t.charAt(0) === '$') t = t.slice(1).trim();
    if (/^[-\u2212\u2013]/.test(t)) return { ok: false, err: "Can't be negative." };
    var m = /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d*))?$/.exec(t);
    if (!m || (m[1] === undefined && (m[2] === undefined || m[2] === ''))) {
      return { ok: false, err: opts.money ? 'Enter a dollar amount, like 175 or 175.50.' : 'Enter a number, like 10 or 4.5.' };
    }
    var frac = m[2] || '';
    if (frac.length > 2) return { ok: false, err: 'Use up to 2 decimal places.' };
    var whole = (m[1] || '0').replace(/,/g, '');
    var cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
    if (!Number.isSafeInteger(cents)) return { ok: false, err: 'That number is too large.' };
    return { ok: true, blank: false, cents: cents };
  }

  function fmtCents(cents) {
    var neg = cents < 0, c = Math.abs(Math.round(cents));
    var dollars = Math.floor(c / 100), rem = c % 100;
    return (neg ? '-' : '') + '$' + commas(dollars) + '.' + (rem < 10 ? '0' : '') + rem;
  }

  function fmtPctHundredths(n) {
    var neg = n < 0, v = Math.abs(n);
    return (neg ? '-' : '') + Math.floor(v / 100) + '.' + (v % 100 < 10 ? '0' : '') + (v % 100) + '%';
  }

  function seBaseCents(netProfitCents) {
    if (!(netProfitCents > 0)) return 0;
    return roundDiv(netProfitCents * S.seFactorNum, S.seFactorDen);
  }

  /* Self-employment tax. W-2 Social Security wages reduce the remaining OASDI wage base.
     Additional Medicare Tax is computed separately and is not part of the 50% SE deduction. */
  function selfEmploymentTax(netProfitCents, w2WagesCents, year, filingStatus) {
    var table = T.yearTable(year);
    var wages = Math.max(0, w2WagesCents || 0);
    var base = seBaseCents(netProfitCents);
    var out = {
      netProfitCents: Math.max(0, netProfitCents || 0),
      seBaseCents: base,
      applies: false,
      socialSecurityCents: 0,
      medicareCents: 0,
      seTaxCents: 0,
      halfSeDeductionCents: 0,
      additionalMedicareCents: 0,
      additionalMedicareOnSeCents: 0,
      additionalMedicareOnWagesCents: 0,
      employerAdditionalMedicareWithheldCents: 0,
      oasdiRoomCents: 0,
      oasdiCapped: false,
      wageBaseCents: table.wageBaseCents
    };
    var ssWages = Math.min(wages, table.wageBaseCents);
    out.oasdiRoomCents = Math.max(0, table.wageBaseCents - ssWages);
    if (base >= S.seMinCents) {
      out.applies = true;
      var ssBase = Math.min(base, out.oasdiRoomCents);
      out.oasdiCapped = base > out.oasdiRoomCents;
      out.socialSecurityCents = roundDiv(ssBase * S.ssRateNum, S.seRateDen);
      out.medicareCents = roundDiv(base * S.medicareRateNum, S.seRateDen);
      out.seTaxCents = out.socialSecurityCents + out.medicareCents;
      out.halfSeDeductionCents = roundDiv(out.seTaxCents, 2);
    }
    var threshold = S.additionalMedicareThresholdCents[filingStatus];
    if (threshold == null) throw new Error('Unsupported filing status');
    var wageOver = Math.max(0, wages - threshold);
    var seRoom = Math.max(0, threshold - wages);
    var seOver = Math.max(0, base - seRoom);
    out.additionalMedicareOnWagesCents = roundDiv(wageOver * S.additionalMedicareRateNum, S.additionalMedicareRateDen);
    out.additionalMedicareOnSeCents = roundDiv(seOver * S.additionalMedicareRateNum, S.additionalMedicareRateDen);
    out.additionalMedicareCents = out.additionalMedicareOnWagesCents + out.additionalMedicareOnSeCents;
    var employerOver = Math.max(0, wages - S.employerAdditionalMedicareWageCents);
    out.employerAdditionalMedicareWithheldCents = roundDiv(employerOver * S.additionalMedicareRateNum, S.additionalMedicareRateDen);
    return out;
  }

  function incomeTaxCents(taxableCents, year, filingStatus) {
    var bands = T.yearTable(year).brackets[filingStatus];
    if (!bands) throw new Error('Unsupported filing status');
    var taxable = Math.max(0, taxableCents || 0);
    var taxNum = 0, prev = 0, i, slice, top;
    for (i = 0; i < bands.length; i++) {
      top = bands[i].upTo == null ? taxable : Math.min(taxable, bands[i].upTo);
      slice = Math.max(0, top - prev);
      taxNum += slice * bands[i].rateTenths;
      prev = bands[i].upTo == null ? prev : bands[i].upTo;
      if (taxable <= prev && bands[i].upTo != null) break;
    }
    return roundDiv(taxNum, 1000);
  }

  function employeeFicaCents(salaryCents, year) {
    var table = T.yearTable(year);
    if (!(salaryCents > 0)) return 0;
    var ss = roundDiv(Math.min(salaryCents, table.wageBaseCents) * S.employeeSsRateNum, S.employeeSsRateDen);
    var med = roundDiv(salaryCents * S.employeeMedicareRateNum, S.employeeMedicareRateDen);
    return ss + med;
  }

  return {
    roundDiv: roundDiv,
    parseCents: parseCents,
    fmtCents: fmtCents,
    fmtPctHundredths: fmtPctHundredths,
    seBaseCents: seBaseCents,
    selfEmploymentTax: selfEmploymentTax,
    incomeTaxCents: incomeTaxCents,
    employeeFicaCents: employeeFicaCents,
    yearTable: T.yearTable,
    STATUTORY: S
  };
});
