/* Locum Tally: verified 2026 and 2027 federal tax figures.
   Sources: Rev. Proc. 2025-32 (2026), Rev. Proc. 2026-35 (2027), IRS self-employment tax pages,
   SSA contribution and benefit base. Runs in the browser (window.LTTaxTables) and in Node. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTTaxTables = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Bracket ceilings are the top of each band, in cents. The last band has no ceiling.
  function bands(pairs) {
    return pairs.map(function (p) { return { upTo: p[0], rateTenths: p[1] }; });
  }

  var YEARS = {
    2026: {
      year: 2026,
      wageBaseCents: 18450000,
      standardDeductionCents: { single: 1610000, mfj: 3220000, hoh: 2415000 },
      brackets: {
        single: bands([[1240000, 100], [5040000, 120], [10570000, 220], [20177500, 240], [25622500, 320], [64060000, 350], [null, 370]]),
        mfj: bands([[2480000, 100], [10080000, 120], [21140000, 220], [40355000, 240], [51245000, 320], [76870000, 350], [null, 370]]),
        hoh: bands([[1770000, 100], [6745000, 120], [10570000, 220], [20175000, 240], [25620000, 320], [64060000, 350], [null, 370]])
      },
      dueDates: [
        { quarter: 1, iso: '2026-04-15', label: 'April 15, 2026', weekday: 'Wednesday', derived: false },
        { quarter: 2, iso: '2026-06-15', label: 'June 15, 2026', weekday: 'Monday', derived: false },
        { quarter: 3, iso: '2026-09-15', label: 'September 15, 2026', weekday: 'Tuesday', derived: false },
        { quarter: 4, iso: '2027-01-15', label: 'January 15, 2027', weekday: 'Friday', derived: false }
      ]
    },
    2027: {
      year: 2027,
      wageBaseCents: 19230000,
      standardDeductionCents: { single: 1660000, mfj: 3320000, hoh: 2492500 },
      brackets: {
        single: bands([[1280000, 100], [5202500, 120], [10912500, 220], [20832500, 240], [26455000, 320], [66137500, 350], [null, 370]]),
        mfj: bands([[2560000, 100], [10405000, 120], [21825000, 220], [41665000, 240], [52910000, 320], [79365000, 350], [null, 370]]),
        hoh: bands([[1825000, 100], [6965000, 120], [10910000, 220], [20830000, 240], [26455000, 320], [66135000, 350], [null, 370]])
      },
      dueDates: [
        { quarter: 1, iso: '2027-04-15', label: 'April 15, 2027', weekday: 'Thursday', derived: false },
        { quarter: 2, iso: '2027-06-15', label: 'June 15, 2027', weekday: 'Tuesday', derived: false },
        { quarter: 3, iso: '2027-09-15', label: 'September 15, 2027', weekday: 'Wednesday', derived: false },
        { quarter: 4, iso: '2028-01-18', label: 'January 18, 2028', weekday: 'Tuesday', derived: true }
      ]
    }
  };

  var STATUTORY = {
    seFactorNum: 9235,
    seFactorDen: 10000,
    ssRateNum: 124,
    medicareRateNum: 29,
    seRateDen: 1000,
    employeeSsRateNum: 62,
    employeeSsRateDen: 1000,
    employeeMedicareRateNum: 145,
    employeeMedicareRateDen: 10000,
    seMinCents: 40000,
    additionalMedicareRateNum: 9,
    additionalMedicareRateDen: 1000,
    additionalMedicareThresholdCents: { single: 20000000, mfj: 25000000, hoh: 20000000 },
    employerAdditionalMedicareWageCents: 20000000
  };

  function yearTable(year) {
    var y = YEARS[year];
    if (!y) throw new Error('Unsupported tax year');
    return y;
  }

  return { YEARS: YEARS, STATUTORY: STATUTORY, yearTable: yearTable };
});
