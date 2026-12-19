/* Quarterly estimated tax calculator page wiring. Math lives in quarterly-tax-math.js. */
(function () {
  'use strict';
  var Q = window.LTQuarterlyTax, M = window.LTTaxMath;
  if (!Q || !M) return;
  function $(s) { return document.querySelector(s); }
  var IDS = ['gross', 'expenses', 'netProfit', 'w2Wages', 'withholding', 'statePct'];

  function setErr(id, msg) {
    var el = document.getElementById(id), box = document.getElementById(id + '-err');
    if (!el || !box) return;
    box.textContent = msg || '';
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  function row(label, value) { return '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>'; }
  function money(c) { return M.fmtCents(c); }

  function readRaw() {
    var raw = {
      year: document.querySelector('input[name="year"]:checked').value,
      filingStatus: $('#filingStatus').value,
      incomeMode: document.querySelector('input[name="incomeMode"]:checked').value
    };
    IDS.forEach(function (id) { raw[id] = document.getElementById(id).value; });
    return raw;
  }

  function update() {
    var raw = readRaw();
    var netMode = raw.incomeMode === 'net';
    $('#gross-wrap').hidden = netMode;
    $('#expenses-wrap').hidden = netMode;
    $('#net-wrap').hidden = !netMode;
    var out = Q.calculate(raw);
    IDS.forEach(function (id) { setErr(id, out.errors[id] || ''); });
    setErr('year', out.errors.year || '');
    setErr('filingStatus', out.errors.filingStatus || '');
    var big = $('#big'), sub = $('#big-sub'), dl = $('#breakdown'), dates = $('#due-dates');
    if (!out.ok) {
      big.textContent = '\u2014';
      sub.textContent = 'Fix the fields marked in red to see the estimate.';
      dl.innerHTML = '';
      dates.innerHTML = '';
      return;
    }
    var r = out.result;
    big.textContent = money(r.quarterlyCents);
    sub.textContent = 'Estimated payment for each of the four due dates, from ' + money(r.remainingCents) + ' still to set aside for ' + r.year + '.';
    dl.innerHTML =
      row('Net 1099 profit', money(r.netProfitCents)) +
      row('W-2 wages', money(r.w2WagesCents)) +
      row('Self-employment tax (Social Security + Medicare)', money(r.se.seTaxCents)) +
      row('Social Security part of SE tax', money(r.se.socialSecurityCents)) +
      row('Medicare part of SE tax', money(r.se.medicareCents)) +
      row('Additional Medicare Tax still to cover', money(r.additionalMedicareRemainingCents)) +
      row('Half of self-employment tax (deduction)', money(r.se.halfSeDeductionCents)) +
      row('Adjusted gross income used here', money(r.agiCents)) +
      row('Standard deduction', money(r.standardDeductionCents)) +
      row('Taxable income', money(r.taxableIncomeCents)) +
      row('Federal income tax', money(r.federalIncomeTaxCents)) +
      row('State tax estimate', money(r.stateTaxCents)) +
      row('Federal income tax withheld from W-2 pay', '\u2212' + money(r.withholdingCents)) +
      row('Total annual estimate still to pay', money(r.remainingCents)) +
      row('Set aside from each 1099 dollar', M.fmtPctHundredths(r.setAsideHundredths));
    dates.innerHTML = r.dueDates.map(function (d) {
      return '<li><strong>Q' + d.quarter + ':</strong> ' + d.label + ' (' + d.weekday + ')' +
        (d.derived ? ' \u2014 derived from the IRS weekend and holiday rule; not yet printed on a 2027 Form 1040-ES.' : '') + '</li>';
    }).join('');
    $('#wage-note').textContent = r.se.oasdiCapped
      ? 'Social Security on 1099 profit is limited because W-2 wages already used part or all of the ' + money(r.wageBaseCents) + ' wage base.'
      : 'Social Security wage base for ' + r.year + ': ' + money(r.wageBaseCents) + '.';
    $('#thousand-note').hidden = !r.underThousand;
    $('#result').dataset.quarterly = String(r.quarterlyCents);
    $('#result').dataset.total = String(r.remainingCents);
  }

  var form = $('#tax-form');
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('reset', function () { setTimeout(update, 0); });
  update();
})();
