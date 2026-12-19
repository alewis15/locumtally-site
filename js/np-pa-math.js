/* 1099 vs W-2 comparison for nurse practitioners and physician assistants.
   Same steps as the 1099 CRNA rate calculator, in integer cents, for 2026 and 2027.
   Compares pay before income tax. Additional Medicare Tax is left out, matching that calculator. */
(function (root, factory) {
  'use strict';
  var tax = (typeof module === 'object' && module.exports) ? require('./tax-math.js') : root.LTTaxMath;
  var api = factory(tax);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTNpPaMath = api;
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  var DEFAULTS = {
    np: {
      salary: '129210', hoursPerWeek: '40', weeksOff: '4', health: '7000', retirementPct: '3',
      disability: '1200', malpractice: '1500', cme: '1500', otherBiz: '1000', rate1099: '85'
    },
    pa: {
      salary: '133260', hoursPerWeek: '40', weeksOff: '4', health: '7000', retirementPct: '3',
      disability: '1200', malpractice: '1800', cme: '1800', otherBiz: '1000', rate1099: '90'
    }
  };

  var LIMITS = {
    salary: 1000000000, rate1099: 1000000, hoursPerWeekHundredths: 16800, weeksOffHundredths: 5199,
    health: 100000000, retirementPctHundredths: 10000, disability: 100000000,
    malpractice: 100000000, cme: 100000000, otherBiz: 100000000
  };

  function seTaxCents(profitCents, year) {
    return M.selfEmploymentTax(profitCents, 0, year, 'single').seTaxCents;
  }

  function profitForNet(targetCents, year) {
    if (!(targetCents > 0)) return 0;
    var lo = 0, hi = targetCents + 50000000, mid, guard = 0;
    while (hi - lo > 0 && guard < 80) {
      mid = Math.floor((lo + hi) / 2);
      if (mid - seTaxCents(mid, year) >= targetCents) hi = mid;
      else lo = mid + 1;
      guard++;
    }
    return hi;
  }

  function parseField(text, money) {
    return M.parseCents(text, { money: !!money });
  }

  function validate(raw) {
    raw = raw || {};
    var errors = {};
    var year = Number(raw.year);
    if (year !== 2026 && year !== 2027) errors.year = 'Choose tax year 2026 or 2027.';
    var role = raw.role === 'pa' ? 'pa' : raw.role === 'np' ? 'np' : '';
    if (!role) errors.role = 'Choose nurse practitioner or physician assistant.';
    var mode = raw.mode === '1099' ? '1099' : 'w2';
    var fields = {
      salary: true, rate1099: true, hoursPerWeek: false, weeksOff: false, health: true,
      retirementPct: false, disability: true, malpractice: true, cme: true, otherBiz: true
    };
    var parsed = {};
    Object.keys(fields).forEach(function (k) {
      parsed[k] = parseField(raw[k], fields[k]);
      if (!parsed[k].ok) errors[k] = parsed[k].err;
    });
    if (mode === 'w2') {
      if (parsed.salary.ok && parsed.salary.blank) errors.salary = 'Enter the W-2 salary.';
      else if (parsed.salary.ok && parsed.salary.cents > LIMITS.salary) errors.salary = 'That amount is too large.';
    } else {
      if (parsed.rate1099.ok && parsed.rate1099.blank) errors.rate1099 = 'Enter the 1099 hourly rate.';
      else if (parsed.rate1099.ok && parsed.rate1099.cents > LIMITS.rate1099) errors.rate1099 = 'That rate is too large.';
    }
    if (parsed.hoursPerWeek.ok && (parsed.hoursPerWeek.blank || parsed.hoursPerWeek.cents <= 0)) errors.hoursPerWeek = 'Enter hours worked per week.';
    else if (parsed.hoursPerWeek.ok && parsed.hoursPerWeek.cents > LIMITS.hoursPerWeekHundredths) errors.hoursPerWeek = 'A week has 168 hours.';
    if (parsed.weeksOff.ok && parsed.weeksOff.blank) parsed.weeksOff.cents = 0;
    if (parsed.weeksOff.ok && parsed.weeksOff.cents > LIMITS.weeksOffHundredths) errors.weeksOff = 'Enter fewer than 52 weeks off.';
    if (parsed.retirementPct.ok && parsed.retirementPct.blank) parsed.retirementPct.cents = 0;
    if (parsed.retirementPct.ok && parsed.retirementPct.cents > LIMITS.retirementPctHundredths) errors.retirementPct = 'Enter a match of 100% or less.';
    ['health', 'disability', 'malpractice', 'cme', 'otherBiz'].forEach(function (k) {
      if (parsed[k].ok && parsed[k].blank) parsed[k].cents = 0;
      if (parsed[k].ok && parsed[k].cents > LIMITS[k]) errors[k] = 'That amount is too large.';
    });
    var ok = Object.keys(errors).length === 0;
    if (!ok) return { ok: false, errors: errors, values: null };
    var hoursHundredths = M.roundDiv(parsed.hoursPerWeek.cents * (5200 - parsed.weeksOff.cents), 100);
    if (!(hoursHundredths > 0)) return { ok: false, errors: { weeksOff: 'Enter hours per week and fewer than 52 weeks off.' }, values: null };
    return {
      ok: true,
      errors: {},
      values: {
        year: year, role: role, mode: mode,
        salaryCents: parsed.salary.blank ? 0 : parsed.salary.cents,
        rateCents: parsed.rate1099.blank ? 0 : parsed.rate1099.cents,
        hoursPerWeekHundredths: parsed.hoursPerWeek.cents,
        weeksOffHundredths: parsed.weeksOff.cents,
        healthCents: parsed.health.cents,
        retirementPctHundredths: parsed.retirementPct.cents,
        disabilityCents: parsed.disability.cents,
        malpracticeCents: parsed.malpractice.cents,
        cmeCents: parsed.cme.cents,
        otherBizCents: parsed.otherBiz.cents,
        hoursHundredths: hoursHundredths
      }
    };
  }

  function bizCents(v) { return v.malpracticeCents + v.cmeCents + v.otherBizCents; }

  function w2To1099(v) {
    var retirement = M.roundDiv(v.salaryCents * v.retirementPctHundredths, 10000);
    var fica = M.employeeFicaCents(v.salaryCents, v.year);
    var w2Value = v.salaryCents - fica + v.healthCents + v.disabilityCents + retirement;
    var profit = profitForNet(w2Value, v.year);
    var se = seTaxCents(profit, v.year);
    var biz = bizCents(v);
    var gross = profit + biz;
    var hourly = M.roundDiv(gross * 100, v.hoursHundredths);
    var w2Hourly = M.roundDiv(v.salaryCents * 100, v.hoursHundredths);
    return {
      hoursHundredths: v.hoursHundredths, retirementCents: retirement, ficaCents: fica, w2ValueCents: w2Value,
      profitCents: profit, seCents: se, bizCents: biz, grossCents: gross, hourlyCents: hourly, w2HourlyCents: w2Hourly,
      wageBaseCents: M.yearTable(v.year).wageBaseCents
    };
  }

  function salaryForAvailable(available, retirementPctHundredths, year) {
    if (!(available > 0)) return 0;
    var lo = 0, hi = available + 50000000, mid, guard = 0;
    while (hi - lo > 0 && guard < 80) {
      mid = Math.floor((lo + hi) / 2);
      var fica = M.employeeFicaCents(mid, year);
      var match = M.roundDiv(mid * retirementPctHundredths, 10000);
      if (mid - fica + match >= available) hi = mid;
      else lo = mid + 1;
      guard++;
    }
    return hi;
  }

  function t1099ToW2(v) {
    var biz = bizCents(v);
    var gross = M.roundDiv(v.rateCents * v.hoursHundredths, 100);
    var profit = gross - biz;
    var short = profit < 0;
    if (profit < 0) profit = 0;
    var se = seTaxCents(profit, v.year);
    var net = profit - se;
    var available = net - v.healthCents - v.disabilityCents;
    var salary = salaryForAvailable(available, v.retirementPctHundredths, v.year);
    return {
      hoursHundredths: v.hoursHundredths, grossCents: gross, bizCents: biz, profitCents: profit, seCents: se,
      netCents: net, availableCents: available, salaryCents: salary,
      ficaCents: M.employeeFicaCents(salary, v.year),
      retirementCents: M.roundDiv(salary * v.retirementPctHundredths, 10000),
      short: short || !(available > 0),
      wageBaseCents: M.yearTable(v.year).wageBaseCents
    };
  }

  function calculate(raw) {
    var v = validate(raw);
    if (!v.ok) return { ok: false, errors: v.errors, result: null };
    var result = v.values.mode === 'w2' ? w2To1099(v.values) : t1099ToW2(v.values);
    result.mode = v.values.mode;
    result.year = v.values.year;
    result.role = v.values.role;
    return { ok: true, errors: {}, result: result, values: v.values };
  }

  return {
    DEFAULTS: DEFAULTS, LIMITS: LIMITS, validate: validate, calculate: calculate,
    w2To1099: w2To1099, t1099ToW2: t1099ToW2, profitForNet: profitForNet, seTaxCents: seTaxCents
  };
});
