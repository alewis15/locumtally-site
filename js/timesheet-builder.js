/* Hours-only locum timesheet builder. Nothing typed here is sent anywhere. */
(function () {
  'use strict';
  var S = window.LTTimesheetMath;
  if (!S) return;
  var KEY = 'lt-tools-timesheet-v1';
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function blankRow() { return { date: '', start: '', end: '', breakMin: '', type: 'regular', notes: '' }; }
  function blank() {
    return { provider: '', credential: '', contact: '', facility: '', periodStart: '', periodEnd: '', prepared: '', timeZone: '', rows: [blankRow(), blankRow(), blankRow()] };
  }
  var state = blank();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* blocked */ }
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY); if (!raw) return;
      var s = JSON.parse(raw), b = blank();
      Object.keys(b).forEach(function (k) { if (k !== 'rows' && typeof s[k] === 'string') b[k] = s[k].slice(0, 200); });
      if (Array.isArray(s.rows) && s.rows.length) {
        b.rows = s.rows.slice(0, S.MAX_ROWS).map(function (r) {
          return { date: String(r.date || ''), start: String(r.start || ''), end: String(r.end || ''), breakMin: String(r.breakMin || ''), type: S.TYPES[r.type] ? r.type : 'regular', notes: String(r.notes || '').slice(0, 200) };
        });
      }
      state = b;
    } catch (e) { /* ignore */ }
  }

  function readMeta() {
    ['provider', 'credential', 'contact', 'facility', 'periodStart', 'periodEnd', 'prepared', 'timeZone'].forEach(function (k) {
      state[k] = document.getElementById(k).value;
    });
  }

  function renderRows() {
    var box = $('#rows');
    box.innerHTML = state.rows.map(function (r, i) {
      return '<div class="row ts-row" data-i="' + i + '">' +
        '<div class="c"><label class="lbl" for="d' + i + '">Date</label><input id="d' + i + '" type="date" data-f="date" value="' + esc(r.date) + '"></div>' +
        '<div class="c"><label class="lbl" for="s' + i + '">Start</label><input id="s' + i + '" type="time" data-f="start" value="' + esc(r.start) + '"></div>' +
        '<div class="c"><label class="lbl" for="e' + i + '">End</label><input id="e' + i + '" type="time" data-f="end" value="' + esc(r.end) + '"></div>' +
        '<div class="c"><label class="lbl" for="b' + i + '">Break (min)</label><input id="b' + i + '" type="text" inputmode="numeric" data-f="breakMin" value="' + esc(r.breakMin) + '"></div>' +
        '<div class="c"><label class="lbl" for="t' + i + '">Type</label><select id="t' + i + '" data-f="type"><option value="regular"' + (r.type === 'regular' ? ' selected' : '') + '>Regular</option><option value="overtime"' + (r.type === 'overtime' ? ' selected' : '') + '>Overtime</option><option value="call"' + (r.type === 'call' ? ' selected' : '') + '>Call</option></select></div>' +
        '<div class="c c-notes"><label class="lbl" for="n' + i + '">Notes</label><input id="n' + i + '" type="text" maxlength="200" data-f="notes" value="' + esc(r.notes) + '"></div>' +
        '<div class="amt" data-hours="' + i + '">\u2014</div>' +
        '<button type="button" class="icon-btn" data-del="' + i + '" aria-label="Remove shift ' + (i + 1) + '">\u00d7</button>' +
        '<p class="detail" data-detail="' + i + '"></p></div>';
    }).join('');
  }

  function fillMeta() {
    ['provider', 'credential', 'contact', 'facility', 'periodStart', 'periodEnd', 'prepared', 'timeZone'].forEach(function (k) {
      document.getElementById(k).value = state[k] || '';
    });
  }

  function update() {
    readMeta();
    var sheet = S.computeSheet({ rows: state.rows });
    sheet.rows.forEach(function (r, i) {
      var hoursEl = document.querySelector('[data-hours="' + i + '"]');
      var detail = document.querySelector('[data-detail="' + i + '"]');
      if (!hoursEl) return;
      if (r.blank) { hoursEl.textContent = '\u2014'; if (detail) detail.textContent = ''; return; }
      if (!r.ok) {
        hoursEl.textContent = '\u2014';
        if (detail) detail.textContent = Object.keys(r.errors).map(function (k) { return r.errors[k]; }).join(' ');
        return;
      }
      hoursEl.textContent = S.fmtHours(r.hoursHundredths);
      if (detail) detail.textContent = (r.overnight ? 'Overnight shift. ' : '') + 'Hours are time out minus time in, minus the unpaid break.';
    });
    $('#t-regular').textContent = S.fmtHours(sheet.regularHundredths);
    $('#t-overtime').textContent = S.fmtHours(sheet.overtimeHundredths);
    $('#t-call').textContent = S.fmtHours(sheet.callHundredths);
    $('#t-total').textContent = S.fmtHours(sheet.totalHundredths);
    $('#week-totals').innerHTML = sheet.weeks.map(function (w) {
      return '<div><dt>Week of ' + esc(w.weekStart) + '</dt><dd>' + S.fmtHours(w.hoursHundredths) + '</dd></div>';
    }).join('');
    $('#ts-status').textContent = sheet.errors ? 'Fix the shift rows marked with a note before you print or download.' : '';
    $('#ts-status').className = sheet.errors ? 'status bad' : 'status';
    renderPrint(sheet);
    save();
    $('#print-sheet').dataset.total = S.fmtHours(sheet.totalHundredths);
  }

  function renderPrint(sheet) {
    var rows = state.rows.map(function (row, i) {
      var r = sheet.rows[i];
      if (!r || r.blank || !r.ok) return '';
      return '<tr><td>' + esc(row.date) + '</td><td>' + esc(S.TYPES[r.type]) + '</td><td>' + esc(row.start) + '</td><td>' + esc(row.end) + (r.overnight ? ' +1' : '') + '</td><td class="num">' + esc(String(r.breakMin || 0)) + '</td><td>' + esc(row.notes) + '</td><td class="num">' + S.fmtHours(r.hoursHundredths) + '</td></tr>';
    }).join('');
    $('#print-sheet').innerHTML =
      '<h1>Locum timesheet</h1><p>Hours only. No rates or dollar amounts.</p>' +
      '<p><strong>' + esc(state.provider || 'Provider') + '</strong>' + (state.credential ? ', ' + esc(state.credential) : '') + '<br>' +
      esc(state.facility || '') + '<br>Period: ' + esc(state.periodStart || '') + ' to ' + esc(state.periodEnd || '') +
      (state.timeZone ? '<br>Time zone: ' + esc(state.timeZone) : '') + '</p>' +
      '<table><thead><tr><th>Date</th><th>Type</th><th>Time in</th><th>Time out</th><th>Break (min)</th><th>Notes</th><th>Hours</th></tr></thead><tbody>' +
      rows + '</tbody></table>' +
      '<p>Regular ' + S.fmtHours(sheet.regularHundredths) + ' · Overtime ' + S.fmtHours(sheet.overtimeHundredths) + ' · Call ' + S.fmtHours(sheet.callHundredths) + ' · Total ' + S.fmtHours(sheet.totalHundredths) + '</p>' +
      '<p>Never enter patient information.</p>';
  }

  function downloadCsv() {
    readMeta();
    var sheet = S.computeSheet({ rows: state.rows });
    if (sheet.errors) { $('#ts-status').textContent = 'Fix the shift rows before downloading the CSV.'; $('#ts-status').className = 'status bad'; return; }
    var csv = S.buildCsv(state, state.rows);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'locum-timesheet.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function init() {
    load();
    fillMeta();
    renderRows();
    $('#rows').addEventListener('input', function (e) {
      var row = e.target.closest('.ts-row'); if (!row) return;
      var i = +row.dataset.i, f = e.target.dataset.f; if (!f) return;
      state.rows[i][f] = e.target.value;
      update();
    });
    $('#rows').addEventListener('change', function (e) {
      var row = e.target.closest('.ts-row'); if (!row) return;
      var i = +row.dataset.i, f = e.target.dataset.f; if (!f) return;
      state.rows[i][f] = e.target.value;
      update();
    });
    $('#rows').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-del]'); if (!btn) return;
      state.rows.splice(+btn.dataset.del, 1);
      if (!state.rows.length) state.rows.push(blankRow());
      renderRows(); update();
    });
    $('#add-row').addEventListener('click', function () {
      if (state.rows.length >= S.MAX_ROWS) return;
      state.rows.push(blankRow()); renderRows(); update();
    });
    $('#ts-form').addEventListener('input', update);
    $('#print-btn').addEventListener('click', function () { update(); window.print(); });
    $('#csv-btn').addEventListener('click', downloadCsv);
    $('#sample-btn').addEventListener('click', function () {
      state = {
        provider: 'Jordan Reyes', credential: 'CRNA', contact: 'jordan.reyes@example.com', facility: 'Mercy Hospital',
        periodStart: '2026-11-15', periodEnd: '2026-11-28', prepared: '2026-11-30', timeZone: 'Eastern Time',
        rows: [
          { date: '2026-11-16', start: '07:00', end: '17:30', breakMin: '30', type: 'regular', notes: '' },
          { date: '2026-11-17', start: '07:00', end: '17:30', breakMin: '30', type: 'regular', notes: '' },
          { date: '2026-11-18', start: '06:45', end: '15:15', breakMin: '30', type: 'regular', notes: '' },
          { date: '2026-11-19', start: '21:40', end: '23:55', breakMin: '', type: 'call', notes: 'On-call window 5:00 PM – 7:00 AM +1' },
          { date: '2026-11-20', start: '07:00', end: '19:00', breakMin: '45', type: 'regular', notes: '' },
          { date: '2026-11-23', start: '07:00', end: '17:30', breakMin: '30', type: 'regular', notes: '' },
          { date: '2026-11-24', start: '19:00', end: '07:30', breakMin: '30', type: 'overtime', notes: 'Overnight' },
          { date: '2026-11-26', start: '06:30', end: '14:45', breakMin: '15', type: 'regular', notes: '' },
          { date: '2026-11-27', start: '10:15', end: '13:45', breakMin: '', type: 'call', notes: 'On-call window 7:00 AM – 7:00 AM +1' },
          { date: '2026-11-28', start: '02:10', end: '03:40', breakMin: '', type: 'call', notes: 'Second call-in' },
          { date: '2026-11-28', start: '07:00', end: '15:30', breakMin: '30', type: 'regular', notes: '' }
        ]
      };
      fillMeta(); renderRows(); update();
    });
    $('#clear-btn').addEventListener('click', function () {
      state = blank();
      try { localStorage.removeItem(KEY); } catch (e) { /* blocked */ }
      fillMeta(); renderRows(); update();
    });
    update();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
