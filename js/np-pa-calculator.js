/* 1099 vs W-2 nurse practitioner and physician assistant calculator. Math lives in np-pa-math.js. */
(function () {
  'use strict';
  var N = window.LTNpPaMath, M = window.LTTaxMath;
  if (!N || !M) return;
  function $(s) { return document.querySelector(s); }
  var IDS = ['salary', 'rate1099', 'hoursPerWeek', 'weeksOff', 'health', 'retirementPct', 'disability', 'malpractice', 'cme', 'otherBiz'];

  function setErr(id, msg) {
    var el = document.getElementById(id), box = document.getElementById(id + '-err');
    if (!el || !box) return;
    box.textContent = msg || '';
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  function row(label, value) { return '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>'; }
  function money(c) { return M.fmtCents(c); }
  function hours(h) { return (h / 100).toFixed(2).replace(/\.00$/, ''); }

  function applyDefaults(role) {
    var d = N.DEFAULTS[role];
    if (!d) return;
    Object.keys(d).forEach(function (k) { var el = document.getElementById(k); if (el) el.value = d[k]; });
  }

  function readRaw() {
    var raw = {
      year: document.querySelector('input[name="year"]:checked').value,
      role: document.querySelector('input[name="role"]:checked').value,
      mode: document.querySelector('input[name="mode"]:checked').value
    };
    IDS.forEach(function (id) { raw[id] = document.getElementById(id).value; });
    return raw;
  }

  function update() {
    var raw = readRaw();
    $('#salary-wrap').hidden = raw.mode !== 'w2';
    $('#rate-wrap').hidden = raw.mode !== '1099';
    var out = N.calculate(raw);
    IDS.forEach(function (id) { setErr(id, out.errors[id] || ''); });
    var big = $('#big'), sub = $('#big-sub'), dl = $('#breakdown');
    if (!out.ok) {
      big.textContent = '\u2014';
      sub.textContent = 'Fix the fields marked in red.';
      dl.innerHTML = '';
      return;
    }
    var r = out.result, roleLabel = raw.role === 'pa' ? 'physician assistant' : 'nurse practitioner';
    if (raw.mode === 'w2') {
      $('#big-label').textContent = 'Equivalent 1099 hourly rate';
      big.textContent = money(r.hourlyCents) + '/hr';
      sub.textContent = 'To match a ' + money(out.values.salaryCents) + ' W-2 ' + roleLabel + ' job, over ' + hours(r.hoursHundredths) + ' hours actually worked.';
      dl.innerHTML =
        row('W-2 salary', money(out.values.salaryCents)) +
        row('Employee Social Security + Medicare', '\u2212' + money(r.ficaCents)) +
        row('Benefits to replace', '+' + money(out.values.healthCents + out.values.disabilityCents + r.retirementCents)) +
        row('Take-home value to match (before income tax)', money(r.w2ValueCents)) +
        row('Self-employment tax on 1099 profit', '+' + money(r.seCents)) +
        row('Business costs', '+' + money(r.bizCents)) +
        row('1099 gross needed', money(r.grossCents)) +
        row('W-2 pay per hour worked', money(r.w2HourlyCents) + '/hr');
      $('#result').dataset.value = (r.hourlyCents / 100).toFixed(2);
    } else {
      $('#big-label').textContent = 'Equivalent W-2 salary';
      big.textContent = money(r.salaryCents);
      sub.textContent = r.short
        ? 'At this rate the 1099 income does not cover the costs and benefits you entered.'
        : 'A W-2 job paying this leaves about the same take-home as ' + money(out.values.rateCents) + '/hr on 1099.';
      dl.innerHTML =
        row('1099 gross', money(r.grossCents)) +
        row('Business costs', '\u2212' + money(r.bizCents)) +
        row('Self-employment tax', '\u2212' + money(r.seCents)) +
        row('Health and disability you pay yourself', '\u2212' + money(out.values.healthCents + out.values.disabilityCents)) +
        row('Left to match (before income tax)', money(r.availableCents)) +
        row('W-2 employee Social Security + Medicare', money(r.ficaCents)) +
        row('Employer retirement match', money(r.retirementCents));
      $('#result').dataset.value = (r.salaryCents / 100).toFixed(2);
    }
    $('#year-note').textContent = raw.year + ' figures: 15.3% self-employment tax on 92.35% of profit, Social Security wage base ' + money(r.wageBaseCents) + '. Estimate only, not tax advice.';
  }

  document.querySelectorAll('input[name="role"]').forEach(function (el) {
    el.addEventListener('change', function () { applyDefaults(el.value); update(); });
  });
  var form = $('#rate-form');
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('reset', function () {
    setTimeout(function () {
      var role = document.querySelector('input[name="role"]:checked').value;
      applyDefaults(role);
      update();
    }, 0);
  });
  update();
})();
