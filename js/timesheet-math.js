/* Hours-only locum timesheet math. No rates, no dollar amounts. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTTimesheetMath = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TYPES = { regular: 'Regular', overtime: 'Overtime', call: 'Call' };
  var MAX_ROWS = 62;

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d, iso: m[1] + '-' + m[2] + '-' + m[3] };
  }

  function parseTime(s) {
    var t = String(s || '').trim();
    var m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(t);
    if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    var am = /^(\d{1,2}):([0-5]\d)\s*([AaPp][Mm])$/.exec(t);
    if (!am) return null;
    var h = parseInt(am[1], 10), min = parseInt(am[2], 10), ap = am[3].toUpperCase();
    if (h < 1 || h > 12) return null;
    if (ap === 'AM') h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
    return h * 60 + min;
  }

  function parseBreak(s) {
    var t = String(s == null ? '' : s).trim();
    if (t === '') return { ok: true, minutes: 0 };
    if (!/^\d+$/.test(t)) return { ok: false, err: 'Enter unpaid break minutes as a whole number.' };
    var n = parseInt(t, 10);
    if (n > 24 * 60) return { ok: false, err: 'A break cannot be longer than 24 hours.' };
    return { ok: true, minutes: n };
  }

  function elapsedMinutes(start, end) {
    var s = parseTime(start), e = parseTime(end);
    if (s == null || e == null) return null;
    var w = e - s;
    if (w <= 0) w += 1440;
    return w;
  }

  function hoursHundredths(minutes) {
    return Math.floor((2 * minutes * 100 + 60) / 120);
  }

  function fmtHours(hundredths) {
    var neg = hundredths < 0, v = Math.abs(hundredths);
    return (neg ? '-' : '') + Math.floor(v / 100) + '.' + (v % 100 < 10 ? '0' : '') + (v % 100);
  }

  function weekday(iso) {
    var p = parseDate(iso);
    return p ? new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() : null;
  }

  function weekStartSunday(iso) {
    var p = parseDate(iso);
    if (!p) return '';
    var wd = weekday(iso);
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d - wd));
    return dt.toISOString().slice(0, 10);
  }

  function csvEscape(value) {
    var s = String(value == null ? '' : value);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function isBlankRow(row) {
    return !String((row.date || '') + (row.start || '') + (row.end || '') + (row.notes || '') + (row.breakMin || '')).trim();
  }

  function computeRow(row) {
    var out = { ok: false, blank: isBlankRow(row), errors: {}, overnight: false, elapsed: 0, worked: 0, hoursHundredths: 0, type: row.type || 'regular' };
    if (out.blank) { out.ok = true; return out; }
    if (!TYPES[out.type]) out.errors.type = 'Choose regular, overtime or call.';
    if (!parseDate(row.date)) out.errors.date = 'Enter a valid date.';
    if (parseTime(row.start) == null) out.errors.start = 'Enter a start time.';
    if (parseTime(row.end) == null) out.errors.end = 'Enter an end time.';
    var br = parseBreak(row.breakMin);
    if (!br.ok) out.errors.breakMin = br.err;
    if (Object.keys(out.errors).length) return out;
    var elapsed = elapsedMinutes(row.start, row.end);
    var startMin = parseTime(row.start), endMin = parseTime(row.end);
    out.overnight = endMin <= startMin;
    out.elapsed = elapsed;
    if (br.minutes >= elapsed) { out.errors.breakMin = 'The unpaid break must be shorter than the shift.'; return out; }
    out.worked = elapsed - br.minutes;
    out.hoursHundredths = hoursHundredths(out.worked);
    out.breakMin = br.minutes;
    out.ok = true;
    return out;
  }

  function computeSheet(input) {
    input = input || {};
    var rows = Array.isArray(input.rows) ? input.rows.slice(0, MAX_ROWS) : [];
    var computed = rows.map(computeRow);
    var errors = 0, regular = 0, overtime = 0, call = 0, total = 0;
    var weeks = {};
    computed.forEach(function (r, i) {
      if (r.blank) return;
      if (!r.ok) { errors++; return; }
      total += r.hoursHundredths;
      if (r.type === 'overtime') overtime += r.hoursHundredths;
      else if (r.type === 'call') call += r.hoursHundredths;
      else regular += r.hoursHundredths;
      var wk = weekStartSunday(rows[i].date);
      weeks[wk] = (weeks[wk] || 0) + r.hoursHundredths;
    });
    var weekList = Object.keys(weeks).sort().map(function (k) { return { weekStart: k, hoursHundredths: weeks[k] }; });
    return {
      rows: computed,
      errors: errors,
      regularHundredths: regular,
      overtimeHundredths: overtime,
      callHundredths: call,
      totalHundredths: total,
      weeks: weekList
    };
  }

  function buildCsv(meta, rows) {
    meta = meta || {};
    var sheet = computeSheet({ rows: rows });
    var lines = [
      'Locum timesheet (hours only). No rates or dollar amounts.',
      'Provider name,' + csvEscape(meta.provider || ''),
      'Credential / title,' + csvEscape(meta.credential || ''),
      'Email or phone,' + csvEscape(meta.contact || ''),
      'Facility,' + csvEscape(meta.facility || ''),
      'Period start,' + csvEscape(meta.periodStart || ''),
      'Period end,' + csvEscape(meta.periodEnd || ''),
      'Prepared date,' + csvEscape(meta.prepared || ''),
      'Time zone,' + csvEscape(meta.timeZone || ''),
      '',
      'Date,Type,Time in,Time out,Overnight,Break (min),Notes,Hours'
    ];
    (rows || []).forEach(function (row, i) {
      var r = sheet.rows[i];
      if (!r || r.blank || !r.ok) return;
      lines.push([
        csvEscape(row.date),
        csvEscape(TYPES[r.type] || r.type),
        csvEscape(row.start),
        csvEscape(row.end),
        r.overnight ? 'Yes' : 'No',
        String(r.breakMin || 0),
        csvEscape(row.notes || ''),
        fmtHours(r.hoursHundredths)
      ].join(','));
    });
    lines.push('');
    sheet.weeks.forEach(function (w) {
      lines.push('Week of ' + w.weekStart + ' hours,' + fmtHours(w.hoursHundredths));
    });
    lines.push('Regular hours,' + fmtHours(sheet.regularHundredths));
    lines.push('Overtime hours,' + fmtHours(sheet.overtimeHundredths));
    lines.push('Call hours,' + fmtHours(sheet.callHundredths));
    lines.push('Total hours,' + fmtHours(sheet.totalHundredths));
    return lines.join('\n') + '\n';
  }

  return {
    TYPES: TYPES, MAX_ROWS: MAX_ROWS,
    parseDate: parseDate, parseTime: parseTime, parseBreak: parseBreak,
    elapsedMinutes: elapsedMinutes, hoursHundredths: hoursHundredths, fmtHours: fmtHours,
    weekStartSunday: weekStartSunday, csvEscape: csvEscape, computeRow: computeRow,
    computeSheet: computeSheet, buildCsv: buildCsv
  };
});
