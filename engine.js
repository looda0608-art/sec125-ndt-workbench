/*!
 * LoodaSec125 — §125 Cafeteria Plan (POP / Health FSA / DCFSA) Nondiscrimination
 * Testing engine (browser-local, no network). Plan years 2026 / 2027.
 *
 * Modules: §125(e) highly compensated individual (officer · >5% shareholder without
 * attribution · prior-year pay over the §414(q)(1)(B) limit · spouse/dependent) ·
 * §416(i)(1) key employee · Prop. Treas. Reg. §1.125-7(b) eligibility test
 * (§1.410(b)-4 safe harbor / unsafe harbor table, 3-year rule) · §125(b)(2) key
 * employee 25% concentration test (§1.125-7(d)) · §125(c) contributions & benefits
 * utilization test with the §125(g)(2) health safe harbor and the §1.125-7(f)
 * premium-only-plan safe harbor · §129(d) DCFSA tests (25% principal-owner
 * concentration, 55% average benefits, classification) · §105(h) self-insured
 * medical / Health FSA eligibility 70/80% test, benefits test and excess
 * reimbursement (§1.105-11(e)) · §125(j) simple cafeteria plan safe harbor ·
 * §125(i) / §129(a)(2) statutory limits · taxable reclassification schedule.
 *
 * All money is handled in integer cents; rates are in basis points (1 bp = 0.01%p,
 * round half up) unless a value is named "*Hundredths" (percent × 100, §410(b) table)
 * or compared with exact integer cross-multiplication.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LoodaSec125 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var BASIS_DATE = '2026-12-20';

  /* ────────────────────────── 2026 / 2027 limits ────────────────────────── */
  var LIMITS = {
    2026: {
      year: 2026,
      hce414q: 160000,        // §414(q)(1)(B) limit for 2026 (applies to 2027 lookback)
      hceLookback: 160000,    // 2025 limit → tests 2025 pay for a 2026 plan year
      keyOfficer: 235000,     // §416(i)(1)(A)(i) — 2026 compensation
      keyOfficerPrior: 230000,// 2025 limit → tests 2025 pay (Prop. Reg. §1.125-7(a)(10))
      key1pct: 150000,        // §416(i)(1)(A)(iii) — not indexed
      dcfsa: 7500,            // §129(a)(2)(A) as amended by P.L. 119-21 §70404
      dcfsaMfs: 3750,
      hfsa: 3400,             // §125(i) — Rev. Proc. 2025-32
      hfsaCarryover: 680,
      source: 'IRS Notice 2025-67 · Rev. Proc. 2025-32 · IRC §129(a)(2)(A) (P.L. 119-21)'
    },
    2027: {
      year: 2027,
      hce414q: 170000,        // §414(q)(1)(B) limit for 2027 (applies to 2028 lookback)
      hceLookback: 160000,    // 2026 limit → tests 2026 pay for a 2027 plan year
      keyOfficer: 245000,     // §416(i)(1)(A)(i) — 2027 compensation
      keyOfficerPrior: 235000,// 2026 limit → tests 2026 pay
      key1pct: 150000,
      dcfsa: 7500,            // unchanged for 2027 (not indexed)
      dcfsaMfs: 3750,
      hfsa: 3500,             // §125(i) — Rev. Proc. 2026-35
      hfsaCarryover: 700,
      source: 'IRS Notice 2026-66 · Rev. Proc. 2026-35 · IRC §129(a)(2)(A)'
    }
  };

  var DEFAULT_PLAN = {
    year: 2026,
    /* plan eligibility conditions (§125(b)(1)(A)) */
    minAge: 21,
    serviceYears: 1,
    serviceHours: 1000,
    excludedClasses: '',
    planRequires3Years: false,
    reasonableClassification: true,
    topPaidElection: false,
    familyAttribution: true,
    /* §125(c) contributions & benefits */
    uniformAvailability: true,
    premiumOnlyPlan: false,
    /* key employee (§125(b)(2)) basis */
    keyEmployeeBasis: 'prior',   // 'prior' | 'current'
    /* DCFSA §129(d) */
    dcfsaExcludeUnder25k: false,
    dcfsaMfs: false,
    /* §105(h) Health FSA */
    hfsaExcludeService3: true,
    hfsaExcludeAge25: true,
    hfsaExcludePartTime: true,
    hfsaExcludeCBA: true,
    hfsaUniformBenefits: true,
    hfsaPartTimeHours: 1820,
    /* §125(j) simple cafeteria plan */
    testSimplePlan: false,
    simplePriorYearEmployees: 0,
    simpleMethod: 'nonelective', // 'nonelective' | 'matching'
    simpleNonelectivePct: 2,
    simpleMatchingCapPct: 6,
    /* §125(b)(2) taxable reclassification input */
    maxTaxableBenefitCents: 0
  };

  /* ────────────────────────── integer helpers ────────────────────────── */
  /** floor(num/den + 0.5) for non-negative integers. */
  function halfUpDiv(num, den) {
    if (den <= 0) return 0;
    return Math.floor((num * 2 + den) / (2 * den));
  }
  /** ceil(num/den) for non-negative integers. */
  function ceilDiv(num, den) {
    if (den <= 0) return 0;
    return Math.floor((num + den - 1) / den);
  }
  /** num / den in basis points (0.01%p), round half up. */
  function bpOf(num, den) {
    if (!den || den <= 0) return 0;
    return halfUpDiv(num * 10000, den);
  }
  function max0(n) { return n > 0 ? n : 0; }
  function min2(a, b) { return a < b ? a : b; }

  function parseYesNo(v) {
    if (v === true) return true;
    if (v === false) return false;
    if (v == null) return null;
    var s = String(v).trim().toLowerCase();
    if (!s) return null;
    if (s === 'y' || s === 'yes' || s === 'true' || s === '1' || s === 'x') return true;
    if (s === 'n' || s === 'no' || s === 'false' || s === '0') return false;
    return null;
  }
  /* "Non-Union", "Nonunion", "Not bargaining", "No union" must not match "union" / "bargain". */
  function negatedBefore(text, idx) {
    return /(^|[^a-z])(non|not|no)[\s\-_\/]*$/.test(text.slice(0, idx));
  }
  function classExcluded(classification, excludedCsv) {
    if (!excludedCsv) return false;
    var cls = String(classification || '').toLowerCase();
    if (!cls) return false;
    var parts = String(excludedCsv).split(/[,;|]/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim().toLowerCase();
      if (!p) continue;
      var at = cls.indexOf(p);
      if (at >= 0 && !negatedBefore(cls, at)) return true;
    }
    return false;
  }
  function isCba(classification) {
    var cls = String(classification || '').toLowerCase();
    var m = /union|cba|collective|bargain/.exec(cls);
    return !!m && !negatedBefore(cls, m.index);
  }
  function isFamilyRelation(rel) {
    var s = String(rel == null ? '' : rel).trim().toLowerCase();
    if (!s) return true; // related-to given without a relationship label: treat as family
    return /spouse|depend|child|son|daughter|wife|husband|partner|minor/.test(s);
  }

  /** Parse a date string to UTC ms. Accepts YYYY-MM-DD, M/D/YYYY, Excel serial. */
  function dateMs(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && v > 20000 && v < 80000) return Math.round((v - 25569) * 86400000);
    var s = String(v).trim();
    var m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(s);
    if (m) {
      var y = +m[3]; if (y < 100) y += (y > 40 ? 1900 : 2000);
      var mm = +m[1], dd = +m[2];
      if (mm > 12) { var t = mm; mm = dd; dd = t; }
      return Date.UTC(y, mm - 1, dd);
    }
    var d = new Date(s);
    if (!isNaN(d)) return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    return null;
  }
  /** Completed whole years of service at a reference date (UTC ms). */
  function completedYears(hireMs, refMs) {
    if (hireMs == null || refMs == null || hireMs > refMs) return 0;
    var h = new Date(hireMs), r = new Date(refMs);
    var y = r.getUTCFullYear() - h.getUTCFullYear();
    if (Date.UTC(r.getUTCFullYear(), h.getUTCMonth(), h.getUTCDate()) > refMs) y--;
    return y < 0 ? 0 : y;
  }

  /* ────────────────────────── plan normalisation ────────────────────────── */
  function normalizePlan(planIn) {
    var p = {};
    for (var k in DEFAULT_PLAN) p[k] = (planIn && planIn[k] !== undefined && planIn[k] !== null) ? planIn[k] : DEFAULT_PLAN[k];
    if (!LIMITS[p.year]) p.year = 2026;
    p.year = Number(p.year);
    p.minAge = Number(p.minAge) || 0;
    p.serviceYears = Number(p.serviceYears) || 0;
    p.serviceHours = Number(p.serviceHours) || 0;
    p.hfsaPartTimeHours = Number(p.hfsaPartTimeHours) || 1820;
    p.simplePriorYearEmployees = Number(p.simplePriorYearEmployees) || 0;
    p.simpleNonelectivePct = Number(p.simpleNonelectivePct) || 0;
    p.simpleMatchingCapPct = Number(p.simpleMatchingCapPct) || 0;
    p.maxTaxableBenefitCents = Math.round(Number(p.maxTaxableBenefitCents) || 0);
    return p;
  }

  /* ────────────────────────── §1.410(b)-4(c)(4) table ────────────────────────── */
  /** Returns { safe: hundredths of percent, unsafe: hundredths } for a NHCE concentration percentage. */
  function harborPercentages(concentrationPct) {
    var n = Math.floor(concentrationPct + 1e-9);
    if (n < 0) n = 0;
    if (n > 99) n = 99;
    var over = max0(n - 60);
    var safe = 5000 - 75 * over;
    var unsafe = max0(4000 - 75 * over);
    if (unsafe < 2000) unsafe = 2000;
    return { safe: safe, unsafe: unsafe, band: n };
  }

  /**
   * Nondiscriminatory classification test (risk group ratio percentage).
   * benefH/b: benefiting / total in the H group; benefN/n: NH group.
   * Returns { ratioBp, status: 'pass'|'facts'|'fail'|'na', safeHundredths, unsafeHundredths, concentrationPct }
   */
  function classificationTest(hTotal, hBenef, nTotal, nBenef) {
    if (!hTotal || !nTotal) {
      return { applicable: false, ratioBp: 0, status: 'na', safeHundredths: 0, unsafeHundredths: 0, concentrationPct: 0 };
    }
    if (hBenef <= 0) {
      // no member of the H group benefits: treated as passing (ratio 100%)
      var conc0 = Math.round(nTotal * 100 / (hTotal + nTotal));
      var hp0 = harborPercentages(nTotal * 100 / (hTotal + nTotal));
      return { applicable: true, ratioBp: 10000, status: 'pass', safeHundredths: hp0.safe, unsafeHundredths: hp0.unsafe, concentrationPct: conc0, noHBenefiting: true };
    }
    var hp = harborPercentages(nTotal * 100 / (hTotal + nTotal));
    var concentrationPct = Math.round(nTotal * 1000 / (hTotal + nTotal)) / 10;
    var ratioBp = bpOf(nBenef * hTotal, nTotal * hBenef);
    var lhs = nBenef * hTotal * 10000;
    var rhsSafe = nTotal * hBenef * hp.safe;
    var rhsUnsafe = nTotal * hBenef * hp.unsafe;
    var status = lhs >= rhsSafe ? 'pass' : (lhs >= rhsUnsafe ? 'facts' : 'fail');
    return { applicable: true, ratioBp: ratioBp, status: status, safeHundredths: hp.safe, unsafeHundredths: hp.unsafe, concentrationPct: concentrationPct };
  }

  /* ────────────────────────── classification of people ────────────────────────── */
  function classify(plan, employees) {
    var lim = LIMITS[plan.year];
    var byId = {};
    var i;
    for (i = 0; i < employees.length; i++) byId[employees[i].id] = employees[i];

    var yearStart = Date.UTC(plan.year, 0, 1);
    var yearEnd = Date.UTC(plan.year, 11, 31);

    // top-paid group (top 20% by lookback pay) when the election is on
    var topPaidSet = null;
    if (plan.topPaidElection) {
      var pool = employees.slice().sort(function (a, b) {
        var ca = (a.priorCompCents != null ? a.priorCompCents : a.compCents);
        var cb = (b.priorCompCents != null ? b.priorCompCents : b.compCents);
        return (cb - ca) || (a.id < b.id ? -1 : 1);
      });
      var topN = Math.max(1, Math.ceil(pool.length * 0.20));
      topPaidSet = {};
      for (i = 0; i < topN && i < pool.length; i++) topPaidSet[pool[i].id] = true;
    }

    // pass 1 — base flags
    var list = [];
    for (i = 0; i < employees.length; i++) {
      var e = employees[i];
      var own = Number(e.ownershipPct) || 0;
      var attrOwn = own;
      if (plan.familyAttribution && e.relatedTo && byId[e.relatedTo] && byId[e.relatedTo] !== e) {
        attrOwn = Math.min(100, own + (Number(byId[e.relatedTo].ownershipPct) || 0));
      }
      var hireMs = dateMs(e.hireDate);
      var yearsBeforeStart = hireMs == null ? null : completedYears(hireMs, yearStart);
      var yearsAtEnd = hireMs == null ? null : completedYears(hireMs, yearEnd);
      var prior = e.priorCompCents != null ? e.priorCompCents : e.compCents;
      var compLookback = prior; // cents
      var hceByComp = compLookback > lim.hceLookback * 100;
      if (hceByComp && plan.topPaidElection && topPaidSet && !topPaidSet[e.id]) hceByComp = false;
      var owner5NoAttr = own > 5;
      var officer = !!e.officer;
      var hciBase = officer || owner5NoAttr || hceByComp;

      // key employee (§416(i)(1)) — compensation year per plan.keyEmployeeBasis
      var compKey = plan.keyEmployeeBasis === 'current' ? e.compCents : prior;
      var keyThreshold = plan.keyEmployeeBasis === 'current' ? lim.keyOfficer : lim.keyOfficerPrior;
      list.push({
        emp: e,
        id: e.id,
        own: own,
        attrOwn: attrOwn,
        hireMs: hireMs,
        yearsBeforeStart: yearsBeforeStart,
        yearsAtEnd: yearsAtEnd,
        compLookbackCents: compLookback,
        compKeyCents: compKey,
        keyThresholdCents: keyThreshold * 100,
        hceByComp: hceByComp,
        owner5NoAttr: owner5NoAttr,
        owner5Attr: attrOwn > 5,
        owner1Attr: attrOwn > 1,
        officer: officer,
        hciBase: hciBase,
        cbaCovered: isCba(e.classification)
      });
    }

    // pass 2 — §125(e) HCI incl. spouse/dependent of an HCI; family HCI flag
    var baseById = {};
    for (i = 0; i < list.length; i++) baseById[list[i].id] = list[i];
    for (i = 0; i < list.length; i++) {
      var x = list[i];
      var famHci = false;
      if (x.emp.relatedTo && baseById[x.emp.relatedTo] && baseById[x.emp.relatedTo] !== x) {
        if (baseById[x.emp.relatedTo].hciBase && isFamilyRelation(x.emp.relationship)) famHci = true;
      }
      x.familyHci = famHci;
      x.hci = x.hciBase || famHci;
      x.hciReason = x.officer ? 'officer' : x.owner5NoAttr ? 'owner5' : x.hceByComp ? 'comp' : famHci ? 'family' : '';
    }

    // key employees: officers over the threshold, capped at min(50, max(3, 10%))
    var maxOfficers = Math.min(50, Math.max(3, Math.floor(employees.length * 0.10)));
    var offCands = list.filter(function (p) { return p.officer && p.compKeyCents > p.keyThresholdCents; });
    offCands.sort(function (a, b) { return (b.compKeyCents - a.compKeyCents) || (a.id < b.id ? -1 : 1); });
    var officerKeys = {};
    for (i = 0; i < Math.min(offCands.length, maxOfficers); i++) officerKeys[offCands[i].id] = true;

    var out = [];
    for (i = 0; i < list.length; i++) {
      var q = list[i];
      var e2 = q.emp;
      var keyOwner5 = q.owner5Attr;
      var keyOwner1 = q.owner1Attr && q.compKeyCents > lim.key1pct * 100;
      var keyOfficer = !!officerKeys[q.id];
      var key = keyOwner5 || keyOwner1 || keyOfficer;
      var keyReason = keyOwner5 ? 'owner5' : keyOwner1 ? 'owner1' : keyOfficer ? 'officer' : '';

      var excludedByClass = classExcluded(e2.classification, plan.excludedClasses);
      var eligible;
      if (e2.eligibleOverride === 'Y') eligible = true;
      else if (e2.eligibleOverride === 'N') eligible = false;
      else {
        eligible = !excludedByClass;
        if (e2.age != null && e2.age < plan.minAge) eligible = false;
        if (q.yearsBeforeStart != null && q.yearsBeforeStart < plan.serviceYears) eligible = false;
        if (e2.hours === 0) eligible = false;
        if (plan.serviceHours > 0 && e2.hours != null && e2.hours < plan.serviceHours) eligible = false;
      }

      var dead = false;
      var termMs = dateMs(e2.terminationDate);
      if (termMs != null && termMs < yearStart) dead = true;

      var hfsaPaid = e2.hfsaPaidCents != null ? e2.hfsaPaidCents : e2.hfsaCents;
      var qualifiedBenefits = e2.popPreTaxCents + e2.hfsaCents + e2.dcfsaCents + e2.employerFlexCents;
      var salaryReduction = e2.popPreTaxCents + e2.hfsaCents + e2.dcfsaCents;

      out.push({
        id: q.id,
        age: e2.age,
        hireMs: q.hireMs,
        hours: e2.hours,
        compCents: e2.compCents,
        priorCompCents: e2.priorCompCents,
        compLookbackCents: q.compLookbackCents,
        compKeyCents: q.compKeyCents,
        keyThresholdCents: q.keyThresholdCents,
        ownershipPct: q.own,
        ownershipAttributedPct: q.attrOwn,
        officer: q.officer,
        classification: e2.classification || '',
        hireDate: e2.hireDate || '',
        terminationDate: e2.terminationDate || '',
        relatedTo: e2.relatedTo || '',
        relationship: e2.relationship || '',
        yearsBeforeStart: q.yearsBeforeStart,
        yearsAtEnd: q.yearsAtEnd,
        cbaCovered: q.cbaCovered,
        excludedByClass: excludedByClass,
        eligible: eligible,
        terminatedBeforeYear: dead,
        hci: q.hci,
        hciBase: q.hciBase,
        hciReason: q.hciReason,
        officerFlag: q.officer,
        owner5NoAttr: q.owner5NoAttr,
        hceByComp: q.hceByComp,
        familyHci: q.familyHci,
        /* §414(q) HCE — used for §129 DCFSA tests and the §125(j) simple plan */
        hce414q: q.owner5Attr || q.hceByComp,
        hce414qReason: q.owner5Attr ? 'owner5' : q.hceByComp ? 'comp' : '',
        key: key,
        keyReason: keyReason,
        officerKey: keyOfficer,
        /* benefit amounts */
        popPreTaxCents: e2.popPreTaxCents,
        healthPremiumCents: e2.healthPremiumCents != null ? e2.healthPremiumCents : 0,
        hasHealthPremium: e2.healthPremiumCents != null,
        employerHealthCents: e2.employerHealthCents != null ? e2.employerHealthCents : 0,
        hasEmployerHealth: e2.employerHealthCents != null,
        hfsaCents: e2.hfsaCents,
        hfsaPaidCents: hfsaPaid,
        hasHfsaPaid: e2.hfsaPaidCents != null,
        hfsaMaxCents: e2.hfsaMaxCents,
        dcfsaCents: e2.dcfsaCents,
        employerFlexCents: e2.employerFlexCents,
        taxableElectionCents: e2.taxableElectionCents,
        qualifiedBenefitsCents: qualifiedBenefits,
        salaryReductionCents: salaryReduction,
        negatives: !!e2.negatives
      });
    }
    return out;
  }

  /* ────────────────────────── §125(b)(1)(A) eligibility test (Prop. §1.125-7(b)) ────────────────────────── */
  function runEligibility(plan, ps) {
    var excludeUnder3 = plan.serviceYears >= 3 || plan.planRequires3Years;
    var pop = ps.filter(function (p) {
      if (p.cbaCovered && !p.key) return false;                    // §1.125-7(b)(3)(ii)(A) (key employees not excluded)
      if (excludeUnder3 && p.yearsBeforeStart != null && p.yearsBeforeStart < 3) return false; // (b)(3)(i)
      return true;
    });
    var hAll = pop.filter(function (p) { return p.hci; });
    var nAll = pop.filter(function (p) { return !p.hci; });
    var hBen = hAll.filter(function (p) { return p.eligible; });
    var nBen = nAll.filter(function (p) { return p.eligible; });
    var ct = classificationTest(hAll.length, hBen.length, nAll.length, nBen.length);

    // 3-year deadline (§1.125-7(b)(2)): employees who completed 3 years must be allowed to participate
    var threeYearViolations = ps.filter(function (p) {
      return p.yearsBeforeStart != null && p.yearsBeforeStart >= 3 && !p.eligible;
    }).map(function (p) { return p.id; });

    /* 'na': no highly compensated individual, or no non-highly-compensated individual, in the
       test group — there is no ratio to compare and nobody to favor, so the ratio test is not failed. */
    var safeRatioPass = ct.status === 'pass' || ct.status === 'na';
    var pass = safeRatioPass && !!plan.reasonableClassification;
    return {
      applicable: true,
      excludeUnder3: excludeUnder3,
      populationCount: pop.length,
      hciTotal: hAll.length, hciBenefiting: hBen.length,
      nhciTotal: nAll.length, nhciBenefiting: nBen.length,
      ratioBp: ct.ratioBp,
      status: ct.status,
      safeHarborHundredths: ct.safeHundredths,
      unsafeHarborHundredths: ct.unsafeHundredths,
      nhciConcentrationPct: ct.concentrationPct,
      safeRatioPass: safeRatioPass,
      reasonableClassification: !!plan.reasonableClassification,
      threeYearViolations: threeYearViolations,
      pass: pass
    };
  }

  /* ────────────────────────── §125(b)(2) key employee concentration ────────────────────────── */
  function runKeyConcentration(plan, ps) {
    var lim = LIMITS[plan.year];
    var keyEmps = ps.filter(function (p) { return p.key; });
    var K = 0, T = 0, i;
    for (i = 0; i < ps.length; i++) T += ps[i].qualifiedBenefitsCents;
    for (i = 0; i < keyEmps.length; i++) K += keyEmps[i].qualifiedBenefitsCents;
    var over = 4 * K - T; // positive when K/T > 25%
    var pass = over <= 0 || T <= 0;
    var excessCents = over > 0 ? ceilDiv(over, 4) : 0;
    var requiredReductionCents = over > 0 ? ceilDiv(over, 3) : 0;
    var requiredNonKeyIncreaseCents = over > 0 ? over : 0;

    // allocate the required reduction: (a) pro rata by qualified benefits, (b) largest first
    var req = requiredReductionCents;
    var proRata = {}, highFirst = {};
    if (req > 0 && K > 0) {
      var assigned = 0;
      var sorted = keyEmps.slice().sort(function (a, b) { return (b.qualifiedBenefitsCents - a.qualifiedBenefitsCents) || (a.id < b.id ? -1 : 1); });
      // pro rata
      for (i = 0; i < sorted.length; i++) {
        var share = (i === sorted.length - 1) ? (req - assigned) : Math.floor(req * sorted[i].qualifiedBenefitsCents / K);
        if (share > sorted[i].qualifiedBenefitsCents) share = sorted[i].qualifiedBenefitsCents;
        proRata[sorted[i].id] = Math.max(0, share);
        assigned += Math.max(0, share);
      }
      // largest first (greedy)
      var left = req;
      for (i = 0; i < sorted.length && left > 0; i++) {
        var take = Math.min(left, sorted[i].qualifiedBenefitsCents);
        highFirst[sorted[i].id] = take;
        left -= take;
      }
    }

    var rows = keyEmps.map(function (p) {
      var maxTax = 0, basis = 'none';
      if (plan.maxTaxableBenefitCents > 0) { maxTax = plan.maxTaxableBenefitCents; basis = 'plan'; }
      else if (p.taxableElectionCents > p.qualifiedBenefitsCents) { maxTax = p.taxableElectionCents; basis = 'elected'; }
      else { maxTax = p.qualifiedBenefitsCents; basis = 'assumed-benefits'; }
      return {
        id: p.id, keyReason: p.keyReason, ownershipPct: p.ownershipAttributedPct,
        compKeyCents: p.compKeyCents, qualifiedBenefitsCents: p.qualifiedBenefitsCents,
        maxTaxableCents: maxTax, maxTaxableBasis: basis,
        reductionProRataCents: proRata[p.id] || 0,
        reductionHighestFirstCents: highFirst[p.id] || 0
      };
    });
    var taxableTotal = 0;
    if (!pass) rows.forEach(function (r) { taxableTotal += r.maxTaxableCents; });

    return {
      applicable: true,
      keyCount: keyEmps.length,
      keyBenefitsCents: K,
      nonKeyBenefitsCents: T - K,
      totalBenefitsCents: T,
      ratioBp: bpOf(K, T),
      thresholdBp: 2500,
      pass: pass,
      over25Cents: excessCents,
      requiredReductionCents: requiredReductionCents,
      requiredNonKeyIncreaseCents: requiredNonKeyIncreaseCents,
      keyEmployees: rows,
      taxableReclassTotalCents: taxableTotal,
      keyEmployeeBasis: plan.keyEmployeeBasis
    };
  }

  /* ────────────────────────── §125(c) contributions & benefits ────────────────────────── */
  function runContribBenefits(plan, ps) {
    var participants = ps.filter(function (p) { return p.eligible; });
    var hcp = participants.filter(function (p) { return p.hci; });
    var nhcp = participants.filter(function (p) { return !p.hci; });
    function sum(arr, key) { var s = 0; for (var i = 0; i < arr.length; i++) s += arr[i][key]; return s; }
    var hcpQb = sum(hcp, 'qualifiedBenefitsCents'), hcpComp = sum(hcp, 'compCents');
    var nhcpQb = sum(nhcp, 'qualifiedBenefitsCents'), nhcpComp = sum(nhcp, 'compCents');
    var hcpEr = sum(hcp, 'employerFlexCents'), nhcpEr = sum(nhcp, 'employerFlexCents');
    var hcpRateBp = bpOf(hcpQb, hcpComp), nhcpRateBp = bpOf(nhcpQb, nhcpComp);
    var hcpErRateBp = bpOf(hcpEr, hcpComp), nhcpErRateBp = bpOf(nhcpEr, nhcpComp);

    var limb1Applicable = hcp.length > 0 && nhcp.length > 0 && hcpComp > 0 && nhcpComp > 0;
    var limb1Pass = !limb1Applicable || (hcpQb * nhcpComp <= nhcpQb * hcpComp);
    var limb2Applicable = limb1Applicable && (hcpEr + nhcpEr > 0);
    var limb2Pass = limb2Applicable && (hcpEr * nhcpComp <= nhcpEr * hcpComp);

    // §125(g)(2) / §1.125-7(e) health benefits safe harbor
    var hp = { applicable: false, evaluated: false, pass: false, majorityHcpCostCents: 0, highestCostCents: 0, testIPass: false, testIIPass: false, excessUniformI: false, excessUniformII: false };
    var withPrem = participants.filter(function (p) { return p.hasHealthPremium && p.healthPremiumCents > 0; });
    var withEr = participants.filter(function (p) { return p.hasEmployerHealth; });
    if (withPrem.length > 0 && withEr.length > 0) {
      hp.applicable = true;
      // majority HCP cost = most frequent premium among HCPs (ties → lower cost)
      var hcpPrem = hcp.filter(function (p) { return p.hasHealthPremium && p.healthPremiumCents > 0; });
      if (hcpPrem.length > 0) {
        var counts = {};
        for (var i = 0; i < hcpPrem.length; i++) counts[hcpPrem[i].healthPremiumCents] = (counts[hcpPrem[i].healthPremiumCents] || 0) + 1;
        var bestC = 0, bestCount = -1;
        Object.keys(counts).forEach(function (k) {
          var c = Number(k), n = counts[k];
          if (n > bestCount || (n === bestCount && c < bestC)) { bestCount = n; bestC = c; }
        });
        hp.majorityHcpCostCents = bestC;
        var highest = 0;
        for (var j = 0; j < withPrem.length; j++) if (withPrem[j].healthPremiumCents > highest) highest = withPrem[j].healthPremiumCents;
        hp.highestCostCents = highest;
        hp.evaluated = true;

        // test (i): every participant's employer contribution >= 100% of majority-HCP cost
        var testI = true;
        for (var a = 0; a < participants.length; a++) {
          if (!participants[a].hasEmployerHealth || participants[a].employerHealthCents < bestC) { testI = false; break; }
        }
        // test (ii): every participant's employer contribution >= 75% of highest-cost coverage
        var testII = true;
        for (var b = 0; b < participants.length; b++) {
          if (!participants[b].hasEmployerHealth || 4 * participants[b].employerHealthCents < 3 * highest) { testII = false; break; }
        }
        hp.testIPass = testI;
        hp.testIIPass = testII;

        // (ii) excess over the threshold must bear a uniform relationship to compensation
        function uniformExcess(threshold, scale) {
          // excess_i = max(0, scale*er_i - threshold)  (integers)
          var any = false;
          var firstEx = 0, firstComp = 0;
          for (var m = 0; m < participants.length; m++) {
            var p = participants[m];
            var ex = max0(scale * p.employerHealthCents - threshold);
            if (ex > 0) {
              if (p.compCents <= 0) return false;
              if (!any) { any = true; firstEx = ex; firstComp = p.compCents; }
              else if (ex * firstComp !== firstEx * p.compCents) return false;
            }
          }
          return true;
        }
        hp.excessUniformI = uniformExcess(bestC, 1);
        hp.excessUniformII = uniformExcess(3 * highest, 4);
        hp.pass = (testI && hp.excessUniformI) || (testII && hp.excessUniformII);
      }
    }

    var eligibilitySafeHarborPass = false; // filled by caller
    var popSafeHarborApplied = false;
    return {
      applicable: true,
      uniformAvailability: !!plan.uniformAvailability,
      participantCount: participants.length,
      hcpCount: hcp.length, nhcpCount: nhcp.length,
      hcpQbCents: hcpQb, hcpCompCents: hcpComp, hcpRateBp: hcpRateBp,
      nhcpQbCents: nhcpQb, nhcpCompCents: nhcpComp, nhcpRateBp: nhcpRateBp,
      limb1Applicable: limb1Applicable, limb1Pass: limb1Pass,
      hcpErCents: hcpEr, nhcpErCents: nhcpEr,
      hcpErRateBp: hcpErRateBp, nhcpErRateBp: nhcpErRateBp,
      limb2Applicable: limb2Applicable, limb2Pass: limb2Pass,
      healthSafeHarbor: hp,
      popSafeHarborApplied: popSafeHarborApplied,
      eligibilitySafeHarborPass: eligibilitySafeHarborPass,
      // how much HCP value or NHCP value would need to move to pass limb 1
      requiredHcpReductionCents: (limb1Applicable && !limb1Pass) ? ceilDiv(hcpQb * nhcpComp - nhcpQb * hcpComp, nhcpComp) : 0,
      requiredNhcpIncreaseCents: (limb1Applicable && !limb1Pass) ? ceilDiv(hcpQb * nhcpComp - nhcpQb * hcpComp, hcpComp) : 0,
      pass: false
    };
  }

  /* ────────────────────────── §129(d) DCFSA tests ────────────────────────── */
  function runDcfsa(plan, ps, lim) {
    var applicable = ps.some(function (p) { return p.dcfsaCents > 0; });
    var participants = ps.filter(function (p) { return p.eligible; });

    /* §129(d)(9) exclusions (subject to §410(b)(4)-like rules) */
    function isExcluded129(p) {
      if (p.age != null && p.age < 21 && !p.hce414q) return true;
      if (p.yearsBeforeStart != null && p.yearsBeforeStart < 1 && !p.hce414q) return true;
      if (p.cbaCovered && p.dcfsaCents === 0) return true; // (d)(9)(B) CBA unit not in the plan
      return false;
    }
    var pop = ps.filter(function (p) { return !isExcluded129(p); });

    /* (d)(4) 25% principal owner concentration */
    var ownerClass = ps.filter(function (p) {
      if (p.ownershipAttributedPct > 5) return true;
      if (p.relatedTo) {
        var rel = null;
        for (var i = 0; i < ps.length; i++) if (ps[i].id === p.relatedTo) { rel = ps[i]; break; }
        if (rel && rel.ownershipAttributedPct > 5 && isFamilyRelation(p.relationship)) return true;
      }
      return false;
    });
    var ownerIds = {};
    ownerClass.forEach(function (p) { ownerIds[p.id] = true; });
    var ownerTotal = 0, grandTotal = 0;
    ps.forEach(function (p) { grandTotal += p.dcfsaCents; if (ownerIds[p.id]) ownerTotal += p.dcfsaCents; });
    var overOwner = 4 * ownerTotal - grandTotal;
    var owner25 = {
      ownerCount: ownerClass.length,
      ownerDcfsaCents: ownerTotal,
      totalDcfsaCents: grandTotal,
      ratioBp: bpOf(ownerTotal, grandTotal),
      pass: overOwner <= 0 || grandTotal <= 0,
      requiredReductionCents: overOwner > 0 ? ceilDiv(overOwner, 3) : 0,
      ownerIds: ownerClass.map(function (p) { return p.id; })
    };

    /* (d)(8) 55% average benefits test */
    var pop55 = pop.filter(function (p) {
      if (plan.dcfsaExcludeUnder25k && p.compCents < 2500000) return false;
      return true;
    });
    var nh = pop55.filter(function (p) { return !p.hce414q; });
    var h = pop55.filter(function (p) { return p.hce414q; });
    var sumNH = 0, sumH = 0;
    nh.forEach(function (p) { sumNH += p.dcfsaCents; });
    h.forEach(function (p) { sumH += p.dcfsaCents; });
    var nNH = nh.length, nH = h.length;
    var avg55Applicable = nNH > 0 && nH > 0 && sumH > 0;
    var avg55Pass = !avg55Applicable || (100 * sumNH * nH >= 55 * sumH * nNH);
    var avg55RatioBp = (nNH > 0 && nH > 0 && sumH > 0) ? bpOf(sumNH * nH, nNH * sumH) : 0;
    var avg55RequiredTotalCents = (nNH > 0 && nH > 0) ? ceilDiv(55 * sumH * nNH, 100 * nH) : 0;
    var avg55 = {
      applicable: avg55Applicable,
      nhceCount: nNH, hceCount: nH,
      nhceTotalCents: sumNH, hceTotalCents: sumH,
      nhceAvgCents: nNH ? Math.floor(sumNH / nNH) : 0,
      hceAvgCents: nH ? Math.floor(sumH / nH) : 0,
      ratioBp: avg55RatioBp,
      thresholdPct: 55,
      pass: avg55Pass,
      excludedUnder25k: !!plan.dcfsaExcludeUnder25k,
      requiredNhceTotalCents: avg55RequiredTotalCents,
      shortfallCents: avg55Pass ? 0 : max0(avg55RequiredTotalCents - sumNH)
    };

    /* (d)(2)/(3) nondiscriminatory classification */
    var cls = classificationTest(
      h.length, h.filter(function (p) { return p.eligible; }).length,
      nh.length, nh.filter(function (p) { return p.eligible; }).length
    );
    var classification = {
      applicable: cls.applicable !== false,
      hceTotal: h.length, hceBenefiting: h.filter(function (p) { return p.eligible; }).length,
      nhceTotal: nh.length, nhceBenefiting: nh.filter(function (p) { return p.eligible; }).length,
      ratioBp: cls.ratioBp, status: cls.status,
      safeHarborHundredths: cls.safeHundredths, unsafeHarborHundredths: cls.unsafeHundredths,
      nhceConcentrationPct: cls.concentrationPct,
      pass: cls.status === 'pass' || cls.status === 'na'
    };

    /* §129(a)(2) limit check */
    var dcfsaLimit = (plan.dcfsaMfs ? lim.dcfsaMfs : lim.dcfsa) * 100;
    var limitOver = [];
    ps.forEach(function (p) {
      if (p.dcfsaCents > dcfsaLimit) limitOver.push({ id: p.id, electionCents: p.dcfsaCents, limitCents: dcfsaLimit, excessCents: p.dcfsaCents - dcfsaLimit });
    });
    var limitCheck = { limitCents: dcfsaLimit, over: limitOver, totalExcessCents: limitOver.reduce(function (s, x) { return s + x.excessCents; }, 0) };

    var pass = !applicable || (owner25.pass && avg55.pass && classification.pass);
    return {
      applicable: applicable,
      owner25: owner25,
      avg55: avg55,
      classification: classification,
      limitCheck: limitCheck,
      pass: pass
    };
  }

  /* ────────────────────────── §105(h) Health FSA / self-insured medical ────────────────────────── */
  function runHfsa105h(plan, ps) {
    var applicable = ps.some(function (p) { return p.hfsaCents > 0 || p.hfsaPaidCents > 0; });

    function isExcludable(p) {
      // §105(h)(3)(B) / §1.105-11(c)(2)(iii)
      if (plan.hfsaExcludeService3 && p.yearsBeforeStart != null && p.yearsBeforeStart < 3) return true;
      /* Treas. Reg. §1.105-11(c)(2)(iii)(B): "not attained age 25 prior to the beginning of the plan
         year"; p.age is the age at plan-year end, so the age on the day before the year is one less. */
      if (plan.hfsaExcludeAge25 && p.age != null && p.age - 1 < 25) return true;
      if (plan.hfsaExcludePartTime && p.hours != null && p.hours < plan.hfsaPartTimeHours) return true;
      if (plan.hfsaExcludeCBA && p.cbaCovered) return true;
      return false;
    }
    var considered = ps.filter(function (p) { return !isExcludable(p); });

    // §105(h)(5) highly compensated individuals
    var officers = ps.filter(function (p) { return p.officer; }).sort(function (a, b) { return (b.compCents - a.compCents) || (a.id < b.id ? -1 : 1); });
    var top5Officers = {};
    for (var i = 0; i < Math.min(5, officers.length); i++) top5Officers[officers[i].id] = true;

    // top-paid 25% pool: excludables who are participants stay in the pool (§105(h)(5)(C))
    var pool105 = ps.filter(function (p) { return !isExcludable(p) || p.hfsaCents > 0 || p.hfsaPaidCents > 0; });
    var ranked = pool105.slice().sort(function (a, b) { return (b.compCents - a.compCents) || (a.id < b.id ? -1 : 1); });
    var top25N = ranked.length ? Math.ceil(ranked.length / 4) : 0; // rounded to the next highest number (§1.105-11(d))
    var top25 = {};
    for (var j = 0; j < top25N && j < ranked.length; j++) top25[ranked[j].id] = true;

    var hciSet = {};
    ps.forEach(function (p) {
      var r = [];
      if (top5Officers[p.id]) r.push('officer5');
      if (p.ownershipAttributedPct > 10) r.push('owner10');
      if (top25[p.id]) r.push('top25');
      p.hci105 = r.length > 0;
      p.hci105Reasons = r;
      if (p.hci105) hciSet[p.id] = true;
    });

    // §105(h)(3)(A) eligibility test — 70% of all (considered) employees, or the 80% alternative
    var allCount = considered.length;
    var eligibleCount = considered.filter(function (p) { return p.eligible; }).length;
    var electCount = considered.filter(function (p) { return p.hfsaCents > 0 || p.hfsaPaidCents > 0; }).length;
    var test70Pass = allCount > 0 && eligibleCount * 100 >= 70 * allCount;
    var test80Pass = allCount > 0 && eligibleCount * 100 >= 70 * allCount && eligibleCount > 0 && electCount * 100 >= 80 * eligibleCount;
    var eligibilityPass = test70Pass || test80Pass;

    // classification alternative (§105(h)(3)(A)(ii), §1.105-11(c)(2)(ii) — §410(b)(1)(B) standards)
    var hCons = considered.filter(function (p) { return p.hci105; });
    var nCons = considered.filter(function (p) { return !p.hci105; });
    var cls = classificationTest(
      hCons.length, hCons.filter(function (p) { return p.eligible; }).length,
      nCons.length, nCons.filter(function (p) { return p.eligible; }).length
    );
    var classification = {
      applicable: cls.applicable !== false,
      hciTotal: hCons.length, hciBenefiting: hCons.filter(function (p) { return p.eligible; }).length,
      nonHciTotal: nCons.length, nonHciBenefiting: nCons.filter(function (p) { return p.eligible; }).length,
      ratioBp: cls.ratioBp, status: cls.status,
      safeHarborHundredths: cls.safeHundredths, unsafeHarborHundredths: cls.unsafeHarborHundredths,
      pass: cls.status === 'pass'
    };
    var eligibilityOverall = eligibilityPass || classification.status === 'pass';

    // §105(h)(4) benefits test
    var maxLimitCheck = null;
    var hciMaxes = ps.filter(function (p) { return p.hci105 && p.hfsaMaxCents != null; }).map(function (p) { return p.hfsaMaxCents; });
    var nonHciMaxes = ps.filter(function (p) { return !p.hci105 && p.hfsaMaxCents != null && (p.hfsaCents > 0 || p.hfsaPaidCents > 0); }).map(function (p) { return p.hfsaMaxCents; });
    var minNonHciMax = null;
    if (hciMaxes.length && nonHciMaxes.length) {
      var maxHci = Math.max.apply(null, hciMaxes);
      minNonHciMax = Math.min.apply(null, nonHciMaxes);
      maxLimitCheck = maxHci <= minNonHciMax;
    }
    var benefitsPass = !!plan.hfsaUniformBenefits && (maxLimitCheck !== false);

    // §105(h)(7) / §1.105-11(e) excess reimbursement of each HCI
    var excess = [];
    var totalExcess = 0;
    var hciPaidTotal = 0, allPaidTotal = 0, hciRegularTotal = 0, allRegularTotal = 0;
    if (!eligibilityOverall || maxLimitCheck === false) {
      // first pass — totals for the coverage fraction (discriminatory benefits excluded)
      ps.forEach(function (p) {
        var disc0 = 0, reg0 = p.hfsaPaidCents;
        if (maxLimitCheck === false && p.hci105 && minNonHciMax != null) {
          disc0 = max0(p.hfsaPaidCents - minNonHciMax);
          reg0 = p.hfsaPaidCents - disc0;
        }
        allPaidTotal += p.hfsaPaidCents;
        allRegularTotal += reg0;
        if (p.hci105) { hciPaidTotal += p.hfsaPaidCents; hciRegularTotal += reg0; }
      });
      // second pass — excess reimbursement per HCI
      ps.forEach(function (p) {
        if (!p.hci105) return;
        var disc = 0, reg = p.hfsaPaidCents;
        if (maxLimitCheck === false && minNonHciMax != null) {
          disc = max0(p.hfsaPaidCents - minNonHciMax);
          reg = p.hfsaPaidCents - disc;
        }
        var cov = 0;
        if (!eligibilityOverall && allRegularTotal > 0) {
          cov = halfUpDiv(reg * hciRegularTotal, allRegularTotal);
        }
        var ex = disc + cov;
        if (ex > 0) {
          excess.push({
            id: p.id,
            reasons: p.hci105Reasons,
            paidCents: p.hfsaPaidCents,
            discriminatoryBenefitCents: disc,
            coverageExcessCents: cov,
            excessCents: ex
          });
          totalExcess += ex;
        }
      });
    }

    return {
      applicable: applicable,
      excludables: ps.filter(function (p) { return isExcludable(p); }).map(function (p) { return p.id; }),
      allCount: allCount, eligibleCount: eligibleCount, electCount: electCount,
      eligiblePctBp: bpOf(eligibleCount, allCount),
      test70Pass: test70Pass, test80Pass: test80Pass, eligibilityPass: eligibilityPass,
      classification: classification,
      eligibilityOverall: eligibilityOverall,
      hciCount: ps.filter(function (p) { return p.hci105; }).length,
      hciIds: ps.filter(function (p) { return p.hci105; }).map(function (p) { return p.id; }),
      poolCount: pool105.length, top25N: top25N,
      uniformBenefits: !!plan.hfsaUniformBenefits,
      maxLimitCheck: maxLimitCheck,
      minNonHciMaxCents: minNonHciMax,
      benefitsPass: benefitsPass,
      excess: excess,
      totalExcessCents: totalExcess,
      pass: !applicable || (eligibilityOverall && benefitsPass)
    };
  }

  /* ────────────────────────── §125(j) simple cafeteria plan ────────────────────────── */
  function runSimple(plan, ps, lim) {
    if (!plan.testSimplePlan) return { tested: false, exempt: false };
    var employeeCount = plan.simplePriorYearEmployees > 0 ? plan.simplePriorYearEmployees : ps.length;
    var eligibleEmployer = employeeCount <= 100;

    // §125(j)(4) all employees with >= 1,000 hours of service in the preceding year must be eligible
    var mustBeEligible = ps.filter(function (p) {
      if (!(p.hours != null && p.hours >= 1000)) return false;  // preceding-year hours proxy: census hours
      if (p.age != null && p.age < 21) return false;
      if (p.yearsBeforeStart != null && p.yearsBeforeStart < 1) return false;
      if (p.cbaCovered) return false;
      return true;
    });
    var participationViolations = mustBeEligible.filter(function (p) { return !p.eligible; }).map(function (p) { return p.id; });
    var eligibilityPass = participationViolations.length === 0;

    // §125(j)(3) contribution requirement on behalf of each qualified employee
    var qualified = ps.filter(function (p) { return p.eligible && !p.hce414q && !p.key; });
    var nonelectiveShort = [], matchingShort = [];
    /* §125(j)(3)(A): the uniform nonelective rate may not be under 2%, and the matching floor is the
       lesser of 6% of pay or twice the salary reduction — neither figure can be lowered by the plan. */
    var pct = Math.max(2, plan.simpleNonelectivePct);
    var capPct = 6;
    qualified.forEach(function (p) {
      var neReq = ceilDiv(pct * p.compCents, 100);
      if (p.employerFlexCents < neReq) nonelectiveShort.push({ id: p.id, requiredCents: neReq, actualCents: p.employerFlexCents });
      var mReq = Math.min(ceilDiv(capPct * p.compCents, 100), 2 * p.salaryReductionCents);
      if (p.employerFlexCents < mReq) matchingShort.push({ id: p.id, requiredCents: mReq, actualCents: p.employerFlexCents });
    });
    // (3)(B) matching rate of an HCE/key employee may not exceed the rate for non-HCE/non-key
    var maxHceRateBp = 0, maxQualRateBp = 0;
    ps.forEach(function (p) {
      if (!p.eligible || p.salaryReductionCents <= 0) return;
      var rate = bpOf(p.employerFlexCents, p.salaryReductionCents);
      if (p.hce414q || p.key) { if (rate > maxHceRateBp) maxHceRateBp = rate; }
      else if (rate > maxQualRateBp) maxQualRateBp = rate;
    });
    var matchRateOk = maxHceRateBp <= maxQualRateBp;
    var nonelectivePass = nonelectiveShort.length === 0;
    var matchingPass = matchingShort.length === 0 && matchRateOk;
    var contributionPass = plan.simpleMethod === 'matching' ? matchingPass : nonelectivePass;
    var exempt = eligibleEmployer && eligibilityPass && contributionPass && !!plan.uniformAvailability;

    return {
      tested: true, exempt: exempt,
      employeeCount: employeeCount, eligibleEmployer: eligibleEmployer,
      mustBeEligibleCount: mustBeEligible.length, participationViolations: participationViolations,
      eligibilityPass: eligibilityPass,
      qualifiedCount: qualified.length,
      method: plan.simpleMethod,
      nonelectivePct: pct, matchingCapPct: capPct,
      nonelectivePass: nonelectivePass, nonelectiveShort: nonelectiveShort,
      matchingPass: matchingPass, matchingShort: matchingShort,
      maxHceMatchRateBp: maxHceRateBp, maxQualMatchRateBp: maxQualRateBp, matchRateOk: matchRateOk,
      contributionPass: contributionPass,
      uniformAvailability: !!plan.uniformAvailability
    };
  }

  /* ────────────────────────── validation / warnings ────────────────────────── */
  function validate(plan, lim, ps, employees) {
    var w = [];
    function add(level, code, msg) { w.push({ level: level, code: code, message: msg }); }
    var seen = {}, dup = [];
    ps.forEach(function (p) { if (seen[p.id]) dup.push(p.id); seen[p.id] = true; });
    if (dup.length) add('warn', 'DUP_ID', 'Duplicate Employee ID(s): ' + dup.slice(0, 5).join(', ') + ' — each row is tested separately, fix the ID column.');
    var neg = ps.filter(function (p) { return p.negatives; });
    if (neg.length) add('warn', 'NEGATIVE', neg.length + ' row(s) carry a negative benefit or pay amount (' + neg.slice(0, 4).map(function (p) { return p.id; }).join(', ') + '). Check the census.');
    var noPrior = ps.filter(function (p) { return p.priorCompCents == null; });
    if (noPrior.length) add('warn', 'NO_PRIOR_COMP', noPrior.length + ' employee(s) have no prior-year compensation column — current-year pay was used for the §125(e) HCE lookback (' + noPrior.slice(0, 4).map(function (p) { return p.id; }).join(', ') + ').');
    var noAge = ps.filter(function (p) { return p.age == null; });
    if (noAge.length) add('warn', 'NO_AGE', noAge.length + ' employee(s) have no age or DOB — age conditions and the §105(h) age-25 exclusion were skipped for them.');
    var noHire = ps.filter(function (p) { return p.hireMs == null; });
    if (noHire.length) add('warn', 'NO_HIRE', noHire.length + ' employee(s) have no hire date — service conditions were skipped for them (' + noHire.slice(0, 4).map(function (p) { return p.id; }).join(', ') + ').');
    var noOwn = ps.every(function (p) { return !(p.ownershipPct > 0); });
    if (noOwn) add('warn', 'NO_OWNERSHIP', 'No employee has an ownership percentage — 5%/10% owner tests and key-employee ownership tests cannot bite.');
    var ownVals = ps.filter(function (p) { return p.ownershipPct > 0; });
    if (ownVals.length && ownVals.every(function (p) { return p.ownershipPct <= 1; })) add('warn', 'OWNERSHIP_FRACTION', 'Every ownership value is between 0 and 1 (' + ownVals.slice(0, 4).map(function (p) { return p.id + ': ' + p.ownershipPct; }).join(', ') + '). A percentage-formatted Excel column arrives as a fraction (55% is read as 0.55), so as loaded nobody can pass the more-than-1%, 5% or 10% owner tests. Enter ownership in percent points (55) and reload.');
    var noPriorPaid = ps.every(function (p) { return !p.hasHfsaPaid; });
    if (noPriorPaid && ps.some(function (p) { return p.hfsaCents > 0; })) add('info', 'HFSA_PAID_ASSUMED', 'No Health FSA reimbursement column — reimbursements are assumed equal to the election for the §105(h) excess-reimbursement calculation.');
    var zeroComp = ps.filter(function (p) { return p.eligible && p.compCents <= 0; });
    if (zeroComp.length) add('warn', 'ZERO_COMP', zeroComp.length + ' eligible participant(s) have $0 or blank compensation and drop out of the §125(c) utilization rates: ' + zeroComp.slice(0, 4).map(function (p) { return p.id; }).join(', ') + '.');
    var overComp = ps.filter(function (p) { return p.salaryReductionCents > p.compCents && p.compCents > 0; });
    if (overComp.length) add('warn', 'BENEFIT_GT_PAY', overComp.length + ' employee(s) elected pre-tax benefits larger than their pay (' + overComp.slice(0, 4).map(function (p) { return p.id; }).join(', ') + '). Check the census.');
    var anyBenefit = ps.some(function (p) { return p.qualifiedBenefitsCents > 0; });
    if (!anyBenefit) add('warn', 'NO_BENEFITS', 'No qualified benefits found — check that the benefit columns were mapped (Pre-tax health premiums, Health FSA, DCFSA, Employer flex credit).');
    var noHci = ps.filter(function (p) { return p.hci; }).length === 0;
    if (noHci) add('warn', 'NO_HCI', 'No highly compensated individual was identified — check officer, ownership and prior-year compensation columns.');
    return w;
  }

  /* ────────────────────────── main computation ────────────────────────── */
  function computeAll(planIn, employeesIn) {
    var plan = normalizePlan(planIn);
    var lim = LIMITS[plan.year];
    var employees = employeesIn || [];
    var ps = classify(plan, employees);
    var warnings = validate(plan, lim, ps, employees);

    var eligibility = runEligibility(plan, ps);
    var keyConc = runKeyConcentration(plan, ps);
    var cb = runContribBenefits(plan, ps);
    cb.eligibilitySafeHarborPass = eligibility.safeRatioPass;
    cb.popSafeHarborApplied = !!plan.premiumOnlyPlan && eligibility.safeRatioPass;
    cb.pass = cb.uniformAvailability && (cb.limb1Pass || cb.limb2Pass || cb.healthSafeHarbor.pass || cb.popSafeHarborApplied);
    var dcfsa = runDcfsa(plan, ps, lim);
    var hfsa = runHfsa105h(plan, ps);
    var simple = runSimple(plan, ps, lim);

    /* statutory limits */
    var hfsaLimit = lim.hfsa * 100;
    var hfsaLimitOver = [];
    ps.forEach(function (p) {
      if (p.hfsaCents > hfsaLimit) hfsaLimitOver.push({ id: p.id, electionCents: p.hfsaCents, limitCents: hfsaLimit, excessCents: p.hfsaCents - hfsaLimit });
    });
    var limitsCheck = {
      hfsaLimitCents: hfsaLimit, hfsaCarryoverCents: lim.hfsaCarryover * 100,
      hfsaOver: hfsaLimitOver, hfsaTotalExcessCents: hfsaLimitOver.reduce(function (s, x) { return s + x.excessCents; }, 0),
      dcfsaLimitCents: dcfsa.limitCheck.limitCents,
      dcfsaOver: dcfsa.limitCheck.over, dcfsaTotalExcessCents: dcfsa.limitCheck.totalExcessCents
    };

    /* taxable reclassification schedule (§125(b)(1) HCPs, §125(b)(2) key employees) */
    var reclass125Fail = !simple.exempt && (!eligibility.pass || !cb.pass);
    var keyFail = !simple.exempt && !keyConc.pass;
    var reclass = ps.map(function (p) {
      var hcpTaxable = 0, keyTaxable = 0, reasons = [];
      if (reclass125Fail && p.eligible && p.hci) { hcpTaxable = p.qualifiedBenefitsCents; if (hcpTaxable > 0) reasons.push(!eligibility.pass ? 'eligibility' : 'contributions-benefits'); }
      if (keyFail && p.key) {
        var row = null;
        for (var i = 0; i < keyConc.keyEmployees.length; i++) if (keyConc.keyEmployees[i].id === p.id) row = keyConc.keyEmployees[i];
        keyTaxable = row ? row.maxTaxableCents : 0;
        if (keyTaxable > 0) reasons.push('key-25%');
      }
      return {
        id: p.id, hci: p.hci, key: p.key, eligible: p.eligible,
        qualifiedBenefitsCents: p.qualifiedBenefitsCents,
        hcpSection125b1Cents: hcpTaxable,
        keySection125b2Cents: keyTaxable,
        totalCents: Math.max(hcpTaxable, keyTaxable),
        reasons: reasons
      };
    }).filter(function (r) { return r.totalCents > 0; });
    var reclassTotal = reclass.reduce(function (s, r) { return s + r.totalCents; }, 0);

    /* overall */
    var failed = [];
    if (!simple.exempt) {
      if (!eligibility.pass) failed.push('eligibility');
      if (!keyConc.pass) failed.push('keyConcentration');
      if (!cb.pass) failed.push('contributionsBenefits');
      if (dcfsa.applicable && !dcfsa.pass) failed.push('dcfsa');
      if (hfsa.applicable && !hfsa.pass) failed.push('hfsa105h');
    }
    var overall = {
      pass: failed.length === 0,
      failedTests: failed,
      exemptSimple: !!simple.exempt,
      reclassTotalCents: reclassTotal,
      hfsaExcessTotalCents: hfsa.totalExcessCents,
      dcfsaExcessLimitCents: dcfsa.limitCheck.totalExcessCents,
      hfsaExcessLimitCents: limitsCheck.hfsaTotalExcessCents
    };

    return {
      version: VERSION,
      basisDate: BASIS_DATE,
      year: plan.year,
      limits: lim,
      plan: plan,
      participants: ps,
      counts: {
        employees: ps.length,
        hci: ps.filter(function (p) { return p.hci; }).length,
        hce414q: ps.filter(function (p) { return p.hce414q; }).length,
        key: ps.filter(function (p) { return p.key; }).length,
        eligible: ps.filter(function (p) { return p.eligible; }).length,
        participants: ps.filter(function (p) { return p.eligible; }).length,
        excludedClass: ps.filter(function (p) { return p.excludedByClass; }).length
      },
      eligibility: eligibility,
      keyConcentration: keyConc,
      cb: cb,
      dcfsa: dcfsa,
      hfsa: hfsa,
      simple: simple,
      limitsCheck: limitsCheck,
      reclassification: reclass,
      overall: overall,
      warnings: warnings
    };
  }

  return {
    VERSION: VERSION,
    BASIS_DATE: BASIS_DATE,
    LIMITS: LIMITS,
    DEFAULT_PLAN: DEFAULT_PLAN,
    harborPercentages: harborPercentages,
    classificationTest: classificationTest,
    normalizePlan: normalizePlan,
    classify: classify,
    computeAll: computeAll,
    bpOf: bpOf,
    halfUpDiv: halfUpDiv,
    ceilDiv: ceilDiv
  };
});
