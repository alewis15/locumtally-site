/* Locum Tally hourly-to-annual pay calculator: page wiring. Math lives in pay-math.js (window.LTPayMath). */
(function () {
  'use strict';
  var M = window.LTPayMath;
  if (!M) return;
  function $(s) { return document.querySelector(s); }
  var IDS = ['rate', 'hoursPerShift', 'shiftsPerWeek', 'weeksWorked', 'extra', 'expenses'];
  var form = $('#pay-form');
  var srTimer = null;

  function setErr(id, msg) {
    var el = document.getElementById(id), box = document.getElementById(id + '-err');
    if (!el || !box) return;
    box.textContent = msg || '';
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  function readRaw() {
    var raw = {};
    IDS.forEach(function (id) { raw[id] = document.getElementById(id).value; });
    raw.extraPer = $('#extraPer').value;
    raw.includeTax = $('#includeTax').checked;
    return raw;
  }
  function row(label, value, cls) {
    return '<div><dt>' + label + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + value + '</dd></div>';
  }
  function money(c) { return c === null ? '\u2014' : M.fmtCents(c); }
  function setSr(text) {
    clearTimeout(srTimer);
    srTimer = setTimeout(function () { $('#sr-summary').textContent = text; }, 600);
  }

  function update() {
    var raw = readRaw();
    $('#expenses-wrap').hidden = !raw.includeTax;
    var out = M.calculate(raw);
    var big = $('#big'), sub = $('#big-sub'), dl = $('#breakdown'), taxBox = $('#tax-box'), status = $('#pay-status');
    IDS.forEach(function (id) { setErr(id, out.errors[id] || ''); });
    status.textContent = ''; status.className = 'status';
    if (!out.ok) {
      big.textContent = '\u2014'; big.classList.remove('long'); sub.textContent = 'Fix the fields marked in red to see your pay.';
      dl.innerHTML = ''; taxBox.hidden = true;
      setSr('Fix the fields marked in red to see your pay.');
      return;
    }
    var r = out.result;
    big.textContent = money(r.annual);
    big.classList.toggle('long', big.textContent.length > 13);
    var shifts = M.fmtHundredths(r.totalShiftsHundredths), hours = M.fmtHundredths(r.totalHoursHundredths);
    sub.textContent = 'Gross a year, from ' + shifts + (shifts === '1' ? ' shift' : ' shifts') + ' and ' + hours + (hours === '1' ? ' hour' : ' hours') + ' of work.';
    dl.innerHTML =
      row('Per month (\u00F7 12)', money(r.monthly)) +
      row('Per week (\u00F7 52)', money(r.weekly52)) +
      (r.perWorkedWeek === null ? row('Per week worked', 'n/a', 'na') : row('Per week worked', money(r.perWorkedWeek))) +
      (r.perShift === null ? row('Per shift', 'n/a', 'na') : row('Per shift', money(r.perShift)));
    if (out.warnings.length) { status.textContent = out.warnings[0]; status.className = 'status pay-warn'; }
    var srText = 'Estimated gross pay ' + money(r.annual) + ' a year, ' + money(r.monthly) + ' a month, ' + money(r.weekly52) + ' a week' +
      (r.perShift === null ? '.' : ', ' + money(r.perShift) + ' a shift.');
    if (r.tax) {
      var t = r.tax; taxBox.hidden = false;
      var html = row('Net profit (gross \u2212 expenses)', money(t.netProfit));
      if (!t.applies) {
        html += row('Self-employment tax', money(0));
        $('#tax-dl').innerHTML = html;
        $('#tax-note').textContent = t.netProfit === 0
          ? 'With no net profit there is no self-employment tax.'
          : 'Self-employment tax starts once 92.35% of net profit reaches $400. Below that, none is owed.';
        srText += ' Self-employment tax: none.';
      } else {
        html += row('Social Security (12.4%)', money(t.socialSecurity)) +
          row('Medicare (2.9%)', money(t.medicare)) +
          row('Self-employment tax a year', money(t.total)) +
          row('Set aside per month', money(t.monthly));
        $('#tax-dl').innerHTML = html;
        $('#tax-note').textContent = 'About ' + M.fmtPctTenths(t.pctOfNetTenths) + ' of net profit.' +
          (t.cappedAtWageBase ? ' Social Security is capped at the $184,500 wage base.' : '');
        srText += ' Self-employment tax ' + money(t.total) + ' a year, ' + money(t.monthly) + ' a month.';
      }
    } else { taxBox.hidden = true; }
    setSr(srText);
  }

  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('reset', function () { setTimeout(function () { update(); $('#rate').focus(); }, 0); });
  update();
  document.documentElement.setAttribute('data-pay-ready', '1');
})();
