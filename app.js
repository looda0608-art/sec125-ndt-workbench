/* §125 Cafeteria Plan Nondiscrimination Testing Workbench — UI (browser-local). */
(function () {
  'use strict';
  var D = document;
  var NDT = window.LoodaSec125;
  var CENSUS = window.LoodaCensus;

  /* ───────────── tiny DOM helpers (textContent only — no innerHTML with data) ───────────── */
  function $(id) { return D.getElementById(id); }
  function h(tag, attrs) {
    var e = D.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === 'class') e.className = attrs[k];
        else if (k === 'text') e.textContent = attrs[k];
        else if (k === 'html') e.innerHTML = attrs[k]; // static strings only — never data
        else if (k.indexOf('on') === 0 && typeof attrs[k] === 'function') e.addEventListener(k.slice(2), attrs[k]);
        else e.setAttribute(k, attrs[k]);
      }
    }
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(parent, kid) {
    if (kid == null) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { add(parent, k); }); return; }
    if (typeof kid === 'string' || typeof kid === 'number') parent.appendChild(D.createTextNode(String(kid)));
    else parent.appendChild(kid);
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  function money(cents) {
    if (cents == null || isNaN(cents)) return '—';
    var neg = cents < 0;
    var s = (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (neg ? '−$' : '$') + s;
  }
  function pct(bp) { return (bp / 100).toFixed(2) + '%'; }
  function hpct(hundredths) { return (hundredths / 100).toFixed(2) + '%'; }
  function num(n) { return (Number(n) || 0).toLocaleString('en-US'); }

  /* ───────────── state ───────────── */
  var state = {
    plan: Object.assign({}, NDT.DEFAULT_PLAN),
    table: null, mapping: {}, employees: [], result: null,
    sourceName: '', loadedYear: null
  };

  /* ───────────── plan form ───────────── */
  var PLAN_FIELDS = [
    ['planYear', 'year', 'int'], ['minAge', 'minAge', 'int'], ['serviceYears', 'serviceYears', 'int'],
    ['serviceHours', 'serviceHours', 'int'], ['excludedClasses', 'excludedClasses', 'str'],
    ['keyBasis', 'keyEmployeeBasis', 'str'], ['maxTaxable', 'maxTaxableBenefitCents', 'cents'],
    ['simplePriorYearEmployees', 'simplePriorYearEmployees', 'int'], ['simpleMethod', 'simpleMethod', 'str'],
    ['simpleNonelectivePct', 'simpleNonelectivePct', 'num'], ['simpleMatchingCapPct', 'simpleMatchingCapPct', 'num'],
    ['hfsaPartTimeHours', 'hfsaPartTimeHours', 'int'],
    ['reasonableClass', 'reasonableClassification', 'bool'], ['topPaid', 'topPaidElection', 'bool'],
    ['familyAttr', 'familyAttribution', 'bool'], ['planRequires3Years', 'planRequires3Years', 'bool'],
    ['uniformAvail', 'uniformAvailability', 'bool'], ['premiumOnly', 'premiumOnlyPlan', 'bool'],
    ['dcfsaUnder25k', 'dcfsaExcludeUnder25k', 'bool'], ['dcfsaMfs', 'dcfsaMfs', 'bool'],
    ['hfsaExcludeService3', 'hfsaExcludeService3', 'bool'], ['hfsaExcludeAge25', 'hfsaExcludeAge25', 'bool'],
    ['hfsaExcludePartTime', 'hfsaExcludePartTime', 'bool'], ['hfsaExcludeCBA', 'hfsaExcludeCBA', 'bool'],
    ['hfsaUniformBenefits', 'hfsaUniformBenefits', 'bool'], ['testSimplePlan', 'testSimplePlan', 'bool']
  ];

  function syncFormFromPlan() {
    PLAN_FIELDS.forEach(function (f) {
      var el = $(f[0]); if (!el) return;
      var v = state.plan[f[1]];
      if (f[2] === 'bool') el.checked = !!v;
      else if (f[2] === 'cents') el.value = v ? String(v / 100) : '0';
      else el.value = v == null ? '' : v;
    });
    var lim = NDT.LIMITS[state.plan.year];
    $('limitsInline').textContent = 'Active limits (' + lim.year + ' · ' + lim.source + '): §414(q)(1)(B) HCE lookback $' + num(lim.hceLookback) +
      ' · key officer $' + num(lim.keyOfficer) + ' (' + (state.plan.keyEmployeeBasis === 'current' ? 'current-year comp' : 'prior-year comp $' + num(lim.keyOfficerPrior)) + ')' +
      ' · key 1% owner $' + num(lim.key1pct) + ' · DCFSA $' + num(lim.dcfsa) + ' ($' + num(lim.dcfsaMfs) + ' MFS)' +
      ' · Health FSA $' + num(lim.hfsa) + ' (carryover $' + num(lim.hfsaCarryover) + ').';
  }

  function readPlanFromForm() {
    var prevYear = Number(state.plan.year);
    PLAN_FIELDS.forEach(function (f) {
      var el = $(f[0]); if (!el) return;
      if (f[2] === 'bool') state.plan[f[1]] = el.checked;
      else if (f[2] === 'int') state.plan[f[1]] = Math.max(0, parseInt(el.value, 10) || 0);
      else if (f[2] === 'num') state.plan[f[1]] = Math.max(0, parseFloat(el.value) || 0);
      else if (f[2] === 'cents') state.plan[f[1]] = Math.max(0, Math.round((parseFloat(el.value) || 0) * 100));
      else state.plan[f[1]] = el.value;
    });
    if (!NDT.LIMITS[state.plan.year]) state.plan.year = 2026;
    state.plan.year = Number(state.plan.year);
    if (typeof state.plan.excludedClasses === 'string') state.plan.excludedClasses = state.plan.excludedClasses.trim();
    syncFormFromPlan();
    if (state.plan.year !== prevYear) rebuildEmployees();
    run();
  }

  /* ───────────── tabs ───────────── */
  var TABS = ['census', 'plan', 'results', 'fixes', 'reports'];
  function setTab(name, focus) {
    TABS.forEach(function (t) {
      var btn = $('tab-' + t), panel = $('panel-' + t);
      var on = t === name;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      if (on && focus && btn.focus) btn.focus();
    });
  }
  function wireTabs() {
    TABS.forEach(function (t) {
      var btn = $('tab-' + t);
      btn.addEventListener('click', function () { setTab(t); });
      btn.addEventListener('keydown', function (e) {
        var i = TABS.indexOf(t);
        if (e.key === 'ArrowRight') { e.preventDefault(); setTab(TABS[(i + 1) % TABS.length], true); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); setTab(TABS[(i + TABS.length - 1) % TABS.length], true); }
      });
    });
  }

  /* ───────────── census loading ───────────── */
  function rebuildEmployees() {
    if (!state.table) { state.employees = []; return; }
    var yr = Number(state.plan.year);
    var emps = CENSUS.buildEmployees(state.table, state.mapping, yr);
    var base = state.loadedYear || yr;
    var diff = yr - base;
    if (diff !== 0) emps.forEach(function (e) { if (e.age != null) e.age += diff; });
    state.employees = emps;
  }

  function loadTable(table, sourceName) {
    state.table = table;
    state.mapping = Object.assign({}, table.mapping);
    state.sourceName = sourceName || 'census';
    state.loadedYear = Number(state.plan.year);
    rebuildEmployees();
    buildMappingUI();
    run();
    renderCensusMeta();
  }

  function renderCensusMeta() {
    var t = state.table;
    if (!t) return;
    var n = t.rows.length;
    var dropLabels = t.sensitive.map(function (s) { return s.header + ' (' + (s.kind === 'ssn' ? 'SSN' : 'name') + ')'; });
    if (t.dobUsed) dropLabels.push(t.dobUsed + ' (DOB → age, then discarded)');
    var st = $('censusStatus');
    clear(st);
    add(st, [h('strong', { text: n + ' employees loaded' }), ' from ', h('strong', { text: state.sourceName }), ' · parsed in this browser tab — nothing was uploaded.' + (t.notes && t.notes.length ? ' ' + t.notes.join('; ') + '.' : '')]);
    var pn = $('privacyNote');
    pn.textContent = dropLabels.length
      ? 'Discarded on load, never stored: ' + dropLabels.join(' · ') + '. Participant rows are keyed by Employee ID only.'
      : 'No SSN, name or DOB column was found in this file — nothing to discard.';
    $('mapDetails').hidden = false;
    $('loadSummary').textContent = t.headers.length + ' fields kept · ' + t.rows.length + ' rows · ' + t.sensitive.length + ' sensitive column(s) discarded';
  }

  function buildMappingUI() {
    var t = state.table, grid = $('mapGrid');
    clear(grid);
    if (!t) return;
    CENSUS.FIELD_DEFS.forEach(function (f) {
      var sel = h('select', { 'data-field': f.key });
      sel.appendChild(h('option', { value: '-1', text: '— not mapped —' }));
      t.headers.forEach(function (hd, i) {
        sel.appendChild(h('option', { value: String(i), text: (i + 1) + '. ' + hd }));
      });
      sel.value = state.mapping[f.key] != null ? String(state.mapping[f.key]) : '-1';
      sel.addEventListener('change', function () {
        var v = parseInt(sel.value, 10);
        if (v >= 0) state.mapping[f.key] = v; else delete state.mapping[f.key];
        rebuildEmployees();
        run();
      });
      grid.appendChild(h('div', { class: 'mf' }, h('label', { text: f.label }), sel));
    });
  }

  function handleFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var tables = CENSUS.tablesFromBuffer(reader.result, file.name, { planYear: Number(state.plan.year) });
        if (!tables.length) { alertMsg('No data rows were found in ' + file.name + '.'); return; }
        var merged = CENSUS.mergeTables(tables);
        loadTable(merged, file.name);
        setTab('census');
      } catch (err) {
        alertMsg('Could not read ' + file.name + ': ' + err.message);
      }
    };
    reader.onerror = function () { alertMsg('Could not read the file.'); };
    reader.readAsArrayBuffer(file);
  }
  function alertMsg(msg) {
    var st = $('censusStatus');
    clear(st);
    add(st, h('span', { class: 'warn', text: msg }));
  }

  function loadSample() {
    var csv = window.LOODA_SEC125_SAMPLE_CSV || '';
    var parsed = CENSUS.parseDelimited(csv);
    var table = CENSUS.prepareTable(parsed.rows, { planYear: 2026 });
    state.plan = Object.assign({}, NDT.DEFAULT_PLAN, { year: 2026, excludedClasses: 'Union' });
    syncFormFromPlan();
    state.loadedYear = 2026;
    loadTable(table, 'Sample Company (25 employees)');
    setTab('census');
  }

  /* ───────────── run + render ───────────── */
  function run() {
    if (!state.employees.length) {
      state.result = null;
      renderEmpty();
      return;
    }
    state.result = NDT.computeAll(state.plan, state.employees);
    renderAll();
  }

  function renderEmpty() {
    ['summaryTiles', 'eligBody', 'keyBody', 'cbBody', 'dcfsaBody', 'hfsaBody', 'simpleBody', 'limitsBody',
      'reclassBody', 'keyFixBody', 'cbFixBody', 'dcfsaFixBody', 'hfsaExcessBody',
      'censusTable', 'warnBox', 'reportSummary'].forEach(function (id) { clear($(id)); });
    $('countsLine').textContent = '';
    var sb = $('stickyBar'); sb.hidden = true;
  }

  function renderAll() {
    var r = state.result;
    renderWarnings(r);
    renderCensusTable(r);
    renderResults(r);
    renderFixes(r);
    renderReports(r);
    renderSticky(r);
  }

  /* ── warnings ── */
  function renderWarnings(r) {
    var box = $('warnBox'); clear(box);
    (r.warnings || []).forEach(function (w) {
      var cls = w.level === 'error' ? 'warn err' : w.level === 'warn' ? 'warn warnlvl' : 'warn info';
      box.appendChild(h('div', { class: cls, text: (w.level === 'error' ? '✕ ' : w.level === 'warn' ? '! ' : 'i ') + w.message }));
    });
  }

  /* ── census table ── */
  function reasonLabel(code) {
    return ({ officer5: '5 highest-paid officer', owner10: '>10% owner', top25: 'top-paid 25%', officer: 'officer', owner5: '>5% owner', comp: 'prior pay', family: 'spouse/dependent', owner1: '>1% owner >$150k' })[code] || code;
  }
  function renderCensusTable(r) {
    var wrap = $('censusTable'); clear(wrap);
    if (!r) return;
    var t = h('table', { class: 'tbl' });
    t.appendChild(h('thead', null, h('tr', null,
      h('th', { text: 'Employee ID' }), h('th', { text: 'Age' }), h('th', { text: 'Service yrs' }), h('th', { text: 'Class' }),
      h('th', { text: 'Eligible' }), h('th', { text: 'HCI §125(e)' }), h('th', { text: 'Key §416(i)' }),
      h('th', { text: 'Comp' }), h('th', { text: 'Prior pay' }), h('th', { text: 'Pre-tax premiums' }),
      h('th', { text: 'Health FSA' }), h('th', { text: 'DCFSA' }), h('th', { text: 'Qualified benefits' }), h('th', { text: 'Flags' }))));
    var tb = h('tbody');
    r.participants.forEach(function (p) {
      var flags = [];
      if (p.hci105) flags.push('§105(h) HCI');
      if (p.hce414q) flags.push('§414(q) HCE');
      if (p.cbaCovered) flags.push('CBA');
      if (p.excludedByClass) flags.push('excluded class');
      if (p.yearsBeforeStart != null && p.yearsBeforeStart >= 3 && !p.eligible) flags.push('3-year rule');
      if (p.terminatedBeforeYear) flags.push('terminated before year');
      if (p.hfsaMaxCents != null) flags.push('HFSa max ' + money(p.hfsaMaxCents));
      var tr = h('tr', { class: (p.eligible ? '' : 'zero') },
        h('td', null, h('span', { class: 'strong', text: p.id }), p.relatedTo ? h('span', { class: 'sub', text: 'related: ' + p.relatedTo + (p.relationship ? ' (' + p.relationship + ')' : '') }) : null),
        h('td', { class: 'num', text: p.age == null ? '—' : String(p.age) }),
        h('td', { class: 'num', text: p.yearsBeforeStart == null ? '—' : String(p.yearsBeforeStart) }),
        h('td', { text: p.classification || '—' }),
        h('td', { text: p.eligible ? 'Yes' : 'No' }),
        h('td', null, p.hci ? h('span', { text: 'HCI' }) : h('span', { text: '—' }), p.hciReason ? h('span', { class: 'sub', text: reasonLabel(p.hciReason) }) : null),
        h('td', null, p.key ? h('span', { text: 'Key' }) : h('span', { text: '—' }), p.keyReason ? h('span', { class: 'sub', text: reasonLabel(p.keyReason) }) : null),
        h('td', { class: 'num', text: money(p.compCents) }),
        h('td', { class: 'num', text: money(p.compLookbackCents) }),
        h('td', { class: 'num', text: money(p.popPreTaxCents) }),
        h('td', { class: 'num', text: money(p.hfsaCents) }),
        h('td', { class: 'num', text: money(p.dcfsaCents) }),
        h('td', { class: 'num', text: money(p.qualifiedBenefitsCents) }),
        h('td', { text: flags.length ? flags.join(' · ') : '—' }));
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    wrap.appendChild(t);
  }

  /* ── small builders ── */
  function resCard(title, pillText, pillCls, kids) {
    var card = h('div', { class: 'rescard' });
    var hd = h('h3', null, title);
    if (pillText) hd.appendChild(h('span', { class: 'pill ' + (pillCls || 'na'), text: pillText }));
    card.appendChild(hd);
    (kids || []).forEach(function (k) { add(card, k); });
    return card;
  }
  function kv(pairs) {
    var box = h('div', { class: 'kv' });
    pairs.forEach(function (p) {
      if (!p) return;
      box.appendChild(h('div', null, h('div', { class: 'k', text: p[0] }), h('div', { class: 'v', text: p[1] })));
    });
    return box;
  }
  function note(text) { return h('p', { class: 'note', text: text }); }
  function table(headers, rows, opts) {
    opts = opts || {};
    var wrap = h('div', { class: 'tablewrap' });
    var t = h('table', { class: 'tbl' });
    t.appendChild(h('thead', null, h('tr', null, headers.map(function (hd) {
      return h('th', { class: hd.num ? 'num' : '', text: hd.label || hd });
    }))));
    var tb = h('tbody');
    rows.forEach(function (row) {
      var tr = h('tr', { class: row.cls || '' });
      (row.cells || row).forEach(function (c, i) {
        var isNum = headers[i] && headers[i].num;
        var cell = h('td', { class: isNum ? 'num' : '' });
        if (c && typeof c === 'object' && c.node) cell.appendChild(c.node);
        else if (c && typeof c === 'object' && c.html) cell.innerHTML = c.html;
        else cell.textContent = c == null ? '—' : String(c);
        tr.appendChild(cell);
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    wrap.appendChild(t);
    return wrap;
  }
  function pillFor(pass, labelPass, labelFail) {
    return pass ? { text: labelPass || 'PASS', cls: 'pass' } : { text: labelFail || 'FAIL', cls: 'fail' };
  }

  /* ── results ── */
  function renderResults(r) {
    $('countsLine').textContent = r.counts.employees + ' employees · ' + r.counts.hci + ' HCI · ' + r.counts.key + ' key · ' + r.counts.eligible + ' eligible · ' + r.year + ' limits';

    /* tiles */
    var tiles = $('summaryTiles'); clear(tiles);
    function tile(k, v, s, cls) {
      tiles.appendChild(h('div', { class: 'tile ' + (cls || '') }, h('div', { class: 'tk', text: k }), h('div', { class: 'tv', text: v }), h('div', { class: 'ts', text: s })));
    }
    var failedNames = { eligibility: 'eligibility', keyConcentration: 'key 25%', contributionsBenefits: 'contributions & benefits', dcfsa: 'DCFSA §129(d)', hfsa105h: '§105(h) Health FSA' };
    tile('§125 overall', r.overall.pass ? 'PASS' : 'FAIL',
      r.simple.exempt ? '§125(j) simple plan — tests treated as met' : (r.overall.pass ? 'all applicable tests pass' : 'failed: ' + r.overall.failedTests.map(function (f) { return failedNames[f] || f; }).join(' · ')),
      r.overall.pass ? 'pass' : 'fail');
    tile('Key employee 25%', pct(r.keyConcentration.ratioBp),
      r.keyConcentration.pass ? 'at or under 25%' : 'over by ' + money(r.keyConcentration.over25Cents),
      r.keyConcentration.pass ? 'pass' : 'fail');
    tile('Eligibility ratio', r.eligibility.status === 'na' ? 'n/a' : pct(r.eligibility.ratioBp),
      r.eligibility.status === 'na' ? 'no HCI, or no non-HCI, in the test group' : 'safe harbor ' + hpct(r.eligibility.safeHarborHundredths) + ' · NHCI ' + r.eligibility.nhciConcentrationPct + '%',
      r.eligibility.pass ? 'pass' : 'fail');
    tile('Contributions & benefits', r.cb.pass ? 'PASS' : 'FAIL',
      'HCP ' + pct(r.cb.hcpRateBp) + ' vs NHCP ' + pct(r.cb.nhcpRateBp), r.cb.pass ? 'pass' : 'fail');
    if (r.dcfsa.applicable) {
      tile('DCFSA 55% average', pct(r.dcfsa.avg55.ratioBp), r.dcfsa.avg55.applicable ? (r.dcfsa.avg55.pass ? '≥ 55% of HCE average' : 'short of 55% by ' + money(r.dcfsa.avg55.shortfallCents)) : 'no HCE / HCE benefits', r.dcfsa.avg55.pass ? 'pass' : 'fail');
      tile('DCFSA owners 25%', pct(r.dcfsa.owner25.ratioBp), r.dcfsa.owner25.pass ? 'at or under 25%' : 'over by ' + money(r.dcfsa.owner25.requiredReductionCents), r.dcfsa.owner25.pass ? 'pass' : 'fail');
    } else {
      tile('DCFSA 55% average', 'n/a', 'no DCFSA benefits in census', 'na');
      tile('DCFSA owners 25%', 'n/a', 'no DCFSA benefits in census', 'na');
    }
    if (r.hfsa.applicable) {
      tile('§105(h) Health FSA', r.hfsa.pass ? 'PASS' : 'FAIL',
        'eligible ' + pct(r.hfsa.eligiblePctBp) + (r.hfsa.benefitsPass ? ' · benefits ok' : ' · benefits test fails'), r.hfsa.pass ? 'pass' : 'fail');
    } else {
      tile('§105(h) Health FSA', 'n/a', 'no Health FSA benefits in census', 'na');
    }
    tile('Simple plan §125(j)', r.simple.tested ? (r.simple.exempt ? 'EXEMPT' : 'NOT MET') : 'not tested',
      r.simple.tested ? (r.simple.exempt ? 'all §125(b)/(c), §105(h), §129(d) tests treated as met' : 'see the simple plan card') : 'tick in Plan setup to evaluate', r.simple.tested ? (r.simple.exempt ? 'pass' : 'fail') : 'na');

    /* eligibility card */
    var e = r.eligibility;
    var pEl = pillFor(e.pass);
    var elKids = [kv([
      ['Test population', String(e.populationCount)],
      ['HCI eligible / total', e.hciBenefiting + ' / ' + e.hciTotal],
      ['NHCI eligible / total', e.nhciBenefiting + ' / ' + e.nhciTotal],
      ['Ratio percentage', e.status === 'na' ? 'n/a' : pct(e.ratioBp)],
      ['NHCI concentration', e.nhciConcentrationPct + '%'],
      ['Safe harbor %', hpct(e.safeHarborHundredths)],
      ['Unsafe harbor %', hpct(e.unsafeHarborHundredths)],
      ['Classification', e.reasonableClassification ? 'reasonable (attested)' : 'NOT reasonable']
    ])];
    elKids.push(note('Prop. Treas. Reg. §1.125-7(b) runs the §1.410(b)-4 nondiscriminatory classification test with highly compensated individual in place of HCE. Ratio = (NHCI eligible ÷ NHCI total) ÷ (HCI eligible ÷ HCI total). Safe harbor = 50% less ¾ point for each whole point the NHCI concentration exceeds 60%; unsafe harbor = 40% less the same reduction, never under 20%. ' + (e.status === 'na' ? 'There is no highly compensated individual, or no non-highly-compensated individual, in the test group, so there is no ratio to compare and the ratio test is treated as not failed.' : e.status === 'pass' ? 'The ratio is at or above the safe harbor.' : e.status === 'facts' ? 'The ratio sits between the unsafe and safe harbors — a facts-and-circumstances determination.' : 'The ratio is below the unsafe harbor — the classification is discriminatory.') + (e.excludeUnder3 ? ' Under-3-year employees were left out of the test because the plan requires three years of service.' : ' The plan lets employees in before three years, so every employee (except collective-bargaining employees) is in the test.')));
    if (e.threeYearViolations.length) elKids.push(h('p', { class: 'note', text: '⚠ §1.125-7(b)(2): employee(s) with three or more years of service not yet eligible: ' + e.threeYearViolations.join(', ') }));
    $('eligBody').replaceChildren(resCard('§125(b)(1)(A) · Eligibility test', pEl.text, pEl.cls, elKids));

    /* key concentration card */
    var k = r.keyConcentration;
    var pK = pillFor(k.pass);
    var kKids = [kv([
      ['Key employees', String(k.keyCount)],
      ['Key qualified benefits', money(k.keyBenefitsCents)],
      ['Total qualified benefits', money(k.totalBenefitsCents)],
      ['Concentration', pct(k.ratioBp) + ' (limit 25.00%)'],
      ['Over the 25% line', money(k.over25Cents)],
      ['Required key reduction', money(k.requiredReductionCents)],
      ['or raise non-key benefits by', money(k.requiredNonKeyIncreaseCents)]
    ])];
    kKids.push(note('§125(b)(2) / Prop. Reg. §1.125-7(d): qualified benefits provided to key employees may not exceed 25% of the aggregate qualified benefits provided to all employees through the plan. Key employees use ' + (k.keyEmployeeBasis === 'prior' ? 'preceding-plan-year' : 'current-plan-year') + ' compensation. If the test fails, each key employee includes the maximum taxable benefit they could have elected (see tab 4).'));
    if (k.keyEmployees.length) {
      kKids.push(table(
        [{ label: 'Key employee' }, { label: 'Reason' }, { label: 'Ownership %', num: true }, { label: 'Comp (key year)', num: true }, { label: 'Qualified benefits', num: true }],
        k.keyEmployees.map(function (row) {
          return [row.id, reasonLabel(row.keyReason), String(row.ownershipPct), money(row.compKeyCents), money(row.qualifiedBenefitsCents)];
        }).concat([{ cls: 'total', cells: ['Total', '', '', '', money(k.keyBenefitsCents)] }])
      ));
    }
    $('keyBody').replaceChildren(resCard('§125(b)(2) · Key employee concentration test (25%)', pK.text, pK.cls, kKids));

    /* C&B card */
    var cb = r.cb;
    var pCb = pillFor(cb.pass);
    var cbKids = [kv([
      ['HCP qualified benefits', money(cb.hcpQbCents)],
      ['HCP aggregate pay', money(cb.hcpCompCents)],
      ['HCP utilization', pct(cb.hcpRateBp)],
      ['NHCP qualified benefits', money(cb.nhcpQbCents)],
      ['NHCP aggregate pay', money(cb.nhcpCompCents)],
      ['NHCP utilization', pct(cb.nhcpRateBp)],
      ['Qualified-benefit limb', cb.limb1Applicable ? (cb.limb1Pass ? 'pass' : 'fail') : 'n/a'],
      ['Flex-credit limb', cb.limb2Applicable ? (cb.limb2Pass ? 'pass (' + pct(cb.hcpErRateBp) + ' vs ' + pct(cb.nhcpErRateBp) + ')' : 'fail (' + pct(cb.hcpErRateBp) + ' vs ' + pct(cb.nhcpErRateBp) + ')') : 'not applicable (no employer flex credits)']
    ])];
    var hs = cb.healthSafeHarbor;
    if (hs.applicable && hs.evaluated) {
      var hsTxt = 'Health benefit safe harbor §125(g)(2): majority-HCP premium ' + money(hs.majorityHcpCostCents) + ', highest-cost premium ' + money(hs.highestCostCents) +
        ' · test (i) 100% of majority-HCP cost for every participant: ' + (hs.testIPass ? 'met' : 'not met') + ' · test (ii) ≥ 75% of highest-cost coverage: ' + (hs.testIIPass ? 'met' : 'not met') +
        ' · excess uniform with pay: (i) ' + (hs.excessUniformI ? 'yes' : 'no') + ' / (ii) ' + (hs.excessUniformII ? 'yes' : 'no') + ' → ' + (hs.pass ? 'safe harbor satisfied' : 'safe harbor not satisfied') + '.';
      cbKids.push(h('p', { class: 'note', text: hsTxt }));
    } else {
      cbKids.push(note('Health benefit safe harbor §125(g)(2): not evaluated — the census needs a Health Premium Cost column and an Employer Health Contribution column.'));
    }
    cbKids.push(note('POP safe harbor §1.125-7(f): ' + (cb.popSafeHarborApplied ? 'applied — the plan is a premium-only plan and passes the eligibility safe harbor percentage test, so §125(c) is deemed satisfied.' : (r.plan.premiumOnlyPlan ? 'not applied — the eligibility safe harbor percentage test did not pass.' : 'not used (premium-only plan box is unchecked).')) +
      ' Availability: ' + (cb.uniformAvailability ? 'uniform (attested).' : 'NOT uniform — the availability test fails.')));
    if (!cb.pass && cb.limb1Applicable) cbKids.push(h('p', { class: 'note', text: 'To pass the utilization limb on this census: reduce HCP qualified benefits by ' + money(cb.requiredHcpReductionCents) + ', or raise NHCP qualified benefits by ' + money(cb.requiredNhcpIncreaseCents) + '.' }));
    $('cbBody').replaceChildren(resCard('§125(c) · Contributions and benefits test', pCb.text, pCb.cls, cbKids));

    /* DCFSA card */
    var dd = r.dcfsa;
    var dKids = [];
    if (!dd.applicable) {
      dKids.push(note('No DCFSA (dependent care) benefits appear in the census — §129(d) tests are not applicable.'));
      $('dcfsaBody').replaceChildren(resCard('§129(d) · Dependent care FSA tests', 'n/a', 'na', dKids));
    } else {
      var pD = pillFor(dd.pass);
      dKids.push(kv([
        ['§129(d)(4) owners 25%', pct(dd.owner25.ratioBp) + ' · ' + (dd.owner25.pass ? 'PASS' : 'FAIL')],
        ['Owner-class DCFSA', money(dd.owner25.ownerDcfsaCents) + ' of ' + money(dd.owner25.totalDcfsaCents)],
        ['§129(d)(8) NHCE / HCE average', pct(dd.avg55.ratioBp) + ' · ' + (dd.avg55.pass ? 'PASS' : 'FAIL')],
        ['NHCE avg · HCE avg', money(dd.avg55.nhceAvgCents) + ' · ' + money(dd.avg55.hceAvgCents)],
        ['§129(d)(2)–(3) classification', pct(dd.classification.ratioBp) + ' · ' + dd.classification.status.toUpperCase()],
        ['§129(a)(2) limit', '$' + num(dd.limitCheck.limitCents / 100) + ' · ' + (dd.limitCheck.over.length ? money(dd.limitCheck.totalExcessCents) + ' over' : 'no election over the limit')]
      ]));
      dKids.push(note('25% owner concentration: ' + (dd.owner25.pass ? 'within the limit.' : 'over — reduce owner-class DCFSA by ' + money(dd.owner25.requiredReductionCents) + '.') + ' Owner class: ' + (dd.owner25.ownerIds.length ? dd.owner25.ownerIds.join(', ') : 'none') + '.' +
        ' 55% average benefits test: ' + (dd.avg55.applicable ? (dd.avg55.pass ? 'passes.' : 'fails — NHCE average is ' + pct(dd.avg55.ratioBp) + ' of the HCE average; NHCE total would need to rise by ' + money(dd.avg55.shortfallCents) + ' (to ' + money(dd.avg55.requiredNhceTotalCents) + ').') : 'not applicable.') +
        ' Counted: ' + dd.avg55.nhceCount + ' non-HCE and ' + dd.avg55.hceCount + ' HCE employees' + (dd.avg55.excludedUnder25k ? ' (employees under $25,000 disregarded)' : '') + '.'));
      if (dd.limitCheck.over.length) {
        dKids.push(table([{ label: 'Over the DCFSA limit' }, { label: 'Election', num: true }, { label: 'Excess (taxable)', num: true }],
          dd.limitCheck.over.map(function (x) { return [x.id, money(x.electionCents), money(x.excessCents)]; })));
      }
      $('dcfsaBody').replaceChildren(resCard('§129(d) · Dependent care FSA tests', pD.text, pD.cls, dKids));
    }

    /* Health FSA §105(h) */
    var hf = r.hfsa;
    var hKids = [];
    if (!hf.applicable) {
      hKids.push(note('No Health FSA benefits appear in the census — the §105(h) test is not applicable.'));
      $('hfsaBody').replaceChildren(resCard('§105(h) · Health FSA / self-insured medical', 'n/a', 'na', hKids));
    } else {
      var pH = pillFor(hf.pass);
      hKids.push(kv([
        ['Employees considered', String(hf.allCount)],
        ['Eligible / covered', hf.eligibleCount + ' (' + pct(hf.eligiblePctBp) + ')'],
        ['Participating (elected)', String(hf.electCount)],
        ['70% eligibility test', hf.test70Pass ? 'PASS' : 'FAIL'],
        ['80% alternative', hf.test80Pass ? 'met' : 'not met'],
        ['Classification test', pct(hf.classification.ratioBp) + ' · ' + hf.classification.status.toUpperCase()],
        ['§105(h) HCIs', hf.hciCount + ' (' + hf.hciIds.join(', ') + ')'],
        ['Benefits test', hf.benefitsPass ? 'pass' : 'FAIL']
      ]));
      hKids.push(note('§105(h)(3)(A): 70% of all employees (after the §105(h)(3)(B) exclusions) must benefit, or 80% of those eligible if 70% of all employees are eligible, or the classification must be nondiscriminatory. Excluded on this census: ' + (hf.excludables.length ? hf.excludables.join(', ') : 'none') + '. The benefits test checks the uniform-benefits attestation and, when a maximum-reimbursement column is present, that no highly compensated individual has a higher maximum (' + (hf.maxLimitCheck === null ? 'no maximum column' : hf.maxLimitCheck ? 'maximum is uniform' : 'higher maximum for HCIs — lowest non-HCI maximum ' + money(hf.minNonHciMaxCents)) + ').'));
      if (hf.excess.length) {
        hKids.push(table(
          [{ label: 'HCI' }, { label: 'Reason' }, { label: 'Reimbursed', num: true }, { label: 'Discriminatory benefit', num: true }, { label: 'Coverage excess', num: true }, { label: 'Excess reimbursement (taxable)', num: true }],
          hf.excess.map(function (x) { return [x.id, x.reasons.map(reasonLabel).join(' + '), money(x.paidCents), money(x.discriminatoryBenefitCents), money(x.coverageExcessCents), money(x.excessCents)]; })
            .concat([{ cls: 'total', cells: ['Total excess reimbursement', '', '', '', '', money(hf.totalExcessCents)] }])
        ));
        hKids.push(note('§105(h)(7) / §1.105-11(e): the excess reimbursement is includible in the highly compensated individual’s gross income in the tax year the plan year ends. A benefit available only to highly compensated individuals is excess in full; an eligibility failure uses reimbursement × (total reimbursements to HCIs ÷ total reimbursements to all employees).'));
      } else if (!hf.pass) {
        hKids.push(note('§105(h)(4) benefits test fails — if the failed benefit is one available only to highly compensated individuals, its reimbursements are excess in full. Add a Health FSA Maximum column to measure the excess.'));
      }
      $('hfsaBody').replaceChildren(resCard('§105(h) · Health FSA / self-insured medical', pH.text, pH.cls, hKids));
    }

    /* simple plan */
    var sp = r.simple;
    var sKids = [];
    if (!sp.tested) {
      sKids.push(note('The §125(j) simple cafeteria plan safe harbor is not being tested. Tick “Test the §125(j) simple cafeteria plan safe harbor” in Plan setup to see whether this census qualifies — if it does, §125(b)/(c), §105(h) and §129(d)(2),(3),(4),(8) are treated as met.'));
      $('simpleBody').replaceChildren(resCard('§125(j) · Simple cafeteria plan safe harbor', 'not tested', 'na', sKids));
    } else {
      var pS = pillFor(sp.exempt, 'EXEMPT', 'NOT MET');
      sKids.push(kv([
        ['Eligible employer (≤ 100)', sp.employeeCount + ' employees · ' + (sp.eligibleEmployer ? 'yes' : 'no')],
        ['1,000-hour participation', sp.participationViolations.length ? sp.participationViolations.length + ' not eligible' : 'met'],
        ['Contribution method', sp.method === 'matching' ? 'match ≥ lesser of ' + sp.matchingCapPct + '% or 2× salary reduction' : 'nonelective ≥ ' + sp.nonelectivePct + '%'],
        ['Contribution requirement', sp.contributionPass ? 'met' : 'not met'],
        ['Qualified employees', String(sp.qualifiedCount)]
      ]));
      sKids.push(note('§125(j)(4)(A): every employee with at least 1,000 hours of service in the preceding plan year must be eligible (a limited age-21, one-year, bargaining and nonresident-alien exception is allowed), and every eligible employee must be able to elect any benefit. §125(j)(3): the employer must contribute a uniform nonelective percentage of at least 2% of pay, or match at least the lesser of 6% of pay or twice the salary reduction, with the matching rate for highly compensated and key employees no higher. Employer contributions from the Employer Flex Credit column: ' + (sp.method === 'nonelective' ? (sp.nonelectiveShort.length ? sp.nonelectiveShort.length + ' qualified employee(s) short.' : 'every qualified employee covered.') : (sp.matchingShort.length ? sp.matchingShort.length + ' qualified employee(s) short.' : 'every qualified employee covered') + (sp.matchRateOk ? '; matching rate ok.' : '; HCE/key matching rate exceeds the others.'))));
      $('simpleBody').replaceChildren(resCard('§125(j) · Simple cafeteria plan safe harbor', pS.text, pS.cls, sKids));
    }

    /* statutory limits */
    var lc = r.limitsCheck;
    var lKids = [note('§125(i): health FSA salary reduction limit $' + num(lc.hfsaLimitCents / 100) + ' (carryover $' + num(lc.hfsaCarryoverCents / 100) + '). §129(a)(2): DCFSA limit $' + num(lc.dcfsaLimitCents / 100) + '. A DCFSA amount above the §129(a)(2) limit is included in gross income to the extent of the excess. A health FSA election above the §125(i) limit is different: under §125(i)(1) a health FSA is not a qualified benefit unless the plan caps salary reductions at the limit, so the excess shown is the amount to refund and report as wages under the correction relief in Notice 2012-40 — not the full exposure if it is left uncorrected.')];
    if (lc.hfsaOver.length) {
      lKids.push(table([{ label: 'Health FSA over the §125(i) limit' }, { label: 'Election', num: true }, { label: 'Excess (taxable)', num: true }],
        lc.hfsaOver.map(function (x) { return [x.id, money(x.electionCents), money(x.excessCents)]; })
          .concat([{ cls: 'total', cells: ['Total', '', money(lc.hfsaTotalExcessCents)] }])));
    } else lKids.push(note('No Health FSA election is over the §125(i) limit.'));
    if (lc.dcfsaOver.length) {
      lKids.push(table([{ label: 'DCFSA over the §129(a)(2) limit' }, { label: 'Election', num: true }, { label: 'Excess (taxable)', num: true }],
        lc.dcfsaOver.map(function (x) { return [x.id, money(x.electionCents), money(x.excessCents)]; })
          .concat([{ cls: 'total', cells: ['Total', '', money(lc.dcfsaTotalExcessCents)] }])));
    } else lKids.push(note('No DCFSA election is over the §129(a)(2) limit.'));
    $('limitsBody').replaceChildren(resCard('Statutory limits · §125(i) Health FSA · §129(a)(2) DCFSA', (lc.hfsaOver.length || lc.dcfsaOver.length) ? 'OVER LIMIT' : 'OK', (lc.hfsaOver.length || lc.dcfsaOver.length) ? 'warn' : 'pass', lKids));
  }

  /* ── reclassification & fixes ── */
  function renderFixes(r) {
    var rc = r.reclassification;
    var kids = [];
    if (!rc.length) {
      kids.push(note('No taxable reclassification on this census — either every §125 test passes or no highly compensated participant / key employee has qualified benefits.'));
    } else {
      kids.push(table(
        [{ label: 'Employee' }, { label: 'HCI' }, { label: 'Key' }, { label: 'Qualified benefits', num: true }, { label: '§125(b)(1) HCP amount', num: true }, { label: '§125(b)(2) key amount', num: true }, { label: 'Total includible', num: true }, { label: 'Reason' }],
        rc.map(function (x) { return [x.id, x.hci ? 'HCI' : '—', x.key ? 'Key' : '—', money(x.qualifiedBenefitsCents), money(x.hcpSection125b1Cents), money(x.keySection125b2Cents), money(x.totalCents), x.reasons.map(function (q) { return q === 'eligibility' ? 'eligibility test' : q === 'contributions-benefits' ? 'contributions & benefits' : q === 'key-25%' ? 'key employee 25%' : q; }).join(' + ')]; })
          .concat([{ cls: 'total', cells: ['Total', '', '', '', '', '', money(r.overall.reclassTotalCents), ''] }])
      ));
      kids.push(note('§125(b)(1): qualified benefits of highly compensated participants become includible when the eligibility or contributions-and-benefits test fails. §125(b)(2): each key employee includes the maximum taxable benefit they could have elected. Where both apply to one person the total shown is the larger of the two amounts.'));
    }
    $('reclassBody').replaceChildren(resCard('Taxable reclassification schedule', rc.length ? money(r.overall.reclassTotalCents) + ' includible' : 'none', rc.length ? 'fail' : 'pass', kids));

    /* key concentration fix */
    var k = r.keyConcentration;
    var kf = [];
    if (k.pass) {
      kf.push(note('The key employee concentration test passes at ' + pct(k.ratioBp) + ' — no benefit reduction is needed.'));
    } else {
      kf.push(kv([
        ['Concentration', pct(k.ratioBp)],
        ['Over the 25% line', money(k.over25Cents)],
        ['Reduce key-employee benefits by', money(k.requiredReductionCents)],
        ['or raise non-key benefits by', money(k.requiredNonKeyIncreaseCents)]
      ]));
      kf.push(note('Reducing key-employee benefits by x lowers both the numerator and the denominator, so x = (4K − T) ÷ 3 where K is the key-employee total and T the total qualified benefits. Raising non-key benefits leaves the numerator alone: y = 4K − T. Two ways to spread the key reduction on this census:'));
      kf.push(table(
        [{ label: 'Key employee' }, { label: 'Qualified benefits', num: true }, { label: 'Pro-rata cut', num: true }, { label: 'Largest-first cut', num: true }, { label: 'Max taxable benefit', num: true }],
        k.keyEmployees.map(function (row) { return [row.id, money(row.qualifiedBenefitsCents), money(row.reductionProRataCents), money(row.reductionHighestFirstCents), money(row.maxTaxableCents) + (row.maxTaxableBasis === 'assumed-benefits' ? ' (assumed = benefits)' : row.maxTaxableBasis === 'elected' ? ' (Cash in Lieu)' : ' (plan option)')]; })
          .concat([{ cls: 'total', cells: ['Total', money(k.keyBenefitsCents), money(k.requiredReductionCents), money(k.requiredReductionCents), money(k.taxableReclassTotalCents)] }])
      ));
      kf.push(note('After the cut the ratio comes to 25.00% on the same census. The taxable amount if the test is left failing is shown in the last column — set the plan’s cash option in Plan setup or map the Cash in Lieu column to replace the assumed figure.'));
    }
    $('keyFixBody').replaceChildren(resCard('Key employee 25% · what would make it pass', k.pass ? 'PASS' : 'FAIL', k.pass ? 'pass' : 'fail', kf));

    /* C&B fix */
    var cb = r.cb;
    var cf = [];
    if (cb.pass) {
      cf.push(note('The contributions and benefits test passes on this census (HCP ' + pct(cb.hcpRateBp) + ' of pay vs NHCP ' + pct(cb.nhcpRateBp) + '). If it were to fail, the plan would need to reduce HCP qualified benefits or raise NHCP benefits so that the HCP utilization no longer exceeds the NHCP rate.'));
    } else {
      cf.push(kv([
        ['HCP utilization', pct(cb.hcpRateBp)],
        ['NHCP utilization', pct(cb.nhcpRateBp)],
        ['Reduce HCP qualified benefits by', money(cb.requiredHcpReductionCents)],
        ['or raise NHCP qualified benefits by', money(cb.requiredNhcpIncreaseCents)]
      ]));
      cf.push(note('A POP that passes the eligibility safe harbor percentage test, or a plan that meets the §125(g)(2) health benefits safe harbor, would be treated as nondiscriminatory without changing the utilization rate.'));
    }
    $('cbFixBody').replaceChildren(resCard('Contributions & benefits · what would make it pass', cb.pass ? 'PASS' : 'FAIL', cb.pass ? 'pass' : 'fail', cf));

    /* DCFSA fix */
    var dd = r.dcfsa;
    var df = [];
    if (!dd.applicable) {
      df.push(note('No DCFSA benefits in the census.'));
    } else {
      df.push(kv([
        ['Owners 25%', pct(dd.owner25.ratioBp) + (dd.owner25.pass ? ' · pass' : ' · fail — cut owners by ' + money(dd.owner25.requiredReductionCents))],
        ['55% average benefits', pct(dd.avg55.ratioBp) + (dd.avg55.pass ? ' · pass' : ' · fail — add ' + money(dd.avg55.shortfallCents))],
        ['NHCE total needed for 55%', money(dd.avg55.requiredNhceTotalCents)],
        ['NHCE total today', money(dd.avg55.nhceTotalCents)],
        ['HCE average', money(dd.avg55.hceAvgCents)],
        ['NHCE average', money(dd.avg55.nhceAvgCents)]
      ]));
      df.push(note('For the 55% test: the non-HCE average is ' + pct(dd.avg55.ratioBp) + ' of the HCE average across ' + dd.avg55.nhceCount + ' non-HCE and ' + dd.avg55.hceCount + ' HCE employees' + (dd.avg55.excludedUnder25k ? ' (under-$25,000 employees disregarded)' : '') + '. ' + (dd.avg55.pass ? 'It meets the 55% floor.' : 'Raising non-HCE dependent care assistance by ' + money(dd.avg55.shortfallCents) + ' in total (about ' + money(Math.ceil(dd.avg55.shortfallCents / Math.max(1, dd.avg55.nhceCount))) + ' per non-HCE employee) would reach 55%. Reducing HCE elections would also lift the ratio.')));
      if (!dd.pass) {
        var hceRows = r.participants.filter(function (p) { return p.hce414q && p.dcfsaCents > 0; });
        if (hceRows.length) {
          df.push(table([{ label: '§414(q) HCE' }, { label: 'DCFSA benefit includible', num: true }],
            hceRows.map(function (p) { return [p.id, money(p.dcfsaCents)]; })
              .concat([{ cls: 'total', cells: ['Total', money(hceRows.reduce(function (s, p) { return s + p.dcfsaCents; }, 0))] }])));
          df.push(note('§129(d)(1): when a §129(d) test fails the program still counts for non-highly-compensated employees only, so each highly compensated employee’s dependent care benefit above is includible. Where the same person is also in the §125 schedule at the top of this tab, that amount already contains their DCFSA — do not add the two.'));
        }
      }
    }
    $('dcfsaFixBody').replaceChildren(resCard('DCFSA §129(d) · what would make it pass', dd.applicable ? (dd.pass ? 'PASS' : 'FAIL') : 'n/a', dd.applicable ? (dd.pass ? 'pass' : 'fail') : 'na', df));

    /* §105(h) excess */
    var hf = r.hfsa;
    var hx = [];
    if (!hf.applicable) {
      hx.push(note('No Health FSA benefits in the census.'));
    } else if (!hf.excess.length) {
      hx.push(note(hf.pass ? 'The §105(h) test passes — no excess reimbursement.' : 'The benefits test fails; reimbursements under a benefit available only to highly compensated individuals are excess in full (add a Health FSA Maximum column to measure it).'));
    } else {
      hx.push(table(
        [{ label: 'HCI' }, { label: 'Reimbursed', num: true }, { label: 'Discriminatory benefit', num: true }, { label: 'Coverage excess', num: true }, { label: 'Excess reimbursement', num: true }],
        hf.excess.map(function (x) { return [x.id, money(x.paidCents), money(x.discriminatoryBenefitCents), money(x.coverageExcessCents), money(x.excessCents)]; })
          .concat([{ cls: 'total', cells: ['Total', '', '', '', money(hf.totalExcessCents)] }])
      ));
      hx.push(note('Benefits-test failure: the excess is the reimbursement over the lowest non-HCI maximum (' + money(hf.minNonHciMaxCents) + ') for each highly compensated individual. Eligibility-failure formula (§1.105-11(e)(3)): reimbursement × (total reimbursements to HCIs ÷ total reimbursements to all employees). Includible in the year the plan year ends.'));
    }
    $('hfsaExcessBody').replaceChildren(resCard('§105(h) · Excess reimbursement worksheet', hf.applicable ? (hf.totalExcessCents ? money(hf.totalExcessCents) + ' taxable' : 'none') : 'n/a', hf.applicable ? (hf.totalExcessCents ? 'fail' : 'pass') : 'na', hx));
  }

  /* ── reports ── */
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    /* a census value such as =HYPERLINK(...) must stay text when the CSV is opened in a spreadsheet */
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = D.createElement('a');
    a.href = url; a.download = name;
    D.body.appendChild(a); a.click();
    setTimeout(function () { D.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
  }
  function summaryCSV() {
    var r = state.result; if (!r) return '';
    var rows = [
      ['§125 cafeteria plan nondiscrimination testing summary'],
      ['Basis date', r.basisDate], ['Plan year', r.year], ['Employees', r.counts.employees], ['HCI (§125(e))', r.counts.hci], ['Key employees', r.counts.key], ['Eligible', r.counts.eligible],
      [],
      ['Test', 'Result', 'Key figure', 'Detail'],
      ['§125 overall', r.overall.pass ? 'PASS' : 'FAIL', '', r.overall.failedTests.join('; ')],
      ['Eligibility §1.125-7(b)', r.eligibility.pass ? 'PASS' : 'FAIL', (r.eligibility.ratioBp / 100).toFixed(2) + '%', 'safe harbor ' + (r.eligibility.safeHarborHundredths / 100).toFixed(2) + '% · NHCI concentration ' + r.eligibility.nhciConcentrationPct + '%'],
      ['Key employee 25% §125(b)(2)', r.keyConcentration.pass ? 'PASS' : 'FAIL', (r.keyConcentration.ratioBp / 100).toFixed(2) + '%', 'key ' + (r.keyConcentration.keyBenefitsCents / 100).toFixed(2) + ' of ' + (r.keyConcentration.totalBenefitsCents / 100).toFixed(2) + ' · reduce by ' + (r.keyConcentration.requiredReductionCents / 100).toFixed(2)],
      ['Contributions & benefits §125(c)', r.cb.pass ? 'PASS' : 'FAIL', (r.cb.hcpRateBp / 100).toFixed(2) + '% vs ' + (r.cb.nhcpRateBp / 100).toFixed(2) + '%', 'HCP vs NHCP qualified benefits as % of pay'],
      ['DCFSA §129(d)(4) owners 25%', r.dcfsa.applicable ? (r.dcfsa.owner25.pass ? 'PASS' : 'FAIL') : 'n/a', (r.dcfsa.owner25.ratioBp / 100).toFixed(2) + '%', 'owner-class ' + (r.dcfsa.owner25.ownerDcfsaCents / 100).toFixed(2) + ' of ' + (r.dcfsa.owner25.totalDcfsaCents / 100).toFixed(2)],
      ['DCFSA §129(d)(8) 55% average', r.dcfsa.applicable ? (r.dcfsa.avg55.pass ? 'PASS' : 'FAIL') : 'n/a', (r.dcfsa.avg55.ratioBp / 100).toFixed(2) + '%', 'NHCE avg ' + (r.dcfsa.avg55.nhceAvgCents / 100).toFixed(2) + ' vs HCE avg ' + (r.dcfsa.avg55.hceAvgCents / 100).toFixed(2)],
      ['DCFSA §129(d)(2)-(3) classification', r.dcfsa.applicable ? r.dcfsa.classification.status.toUpperCase() : 'n/a', (r.dcfsa.classification.ratioBp / 100).toFixed(2) + '%', ''],
      ['DCFSA §129(a)(2) limit', r.dcfsa.applicable ? (r.dcfsa.limitCheck.over.length ? 'OVER LIMIT' : 'OK') : 'n/a', (r.dcfsa.limitCheck.totalExcessCents / 100).toFixed(2), 'limit ' + (r.dcfsa.limitCheck.limitCents / 100).toFixed(2)],
      ['§105(h)(3) eligibility', r.hfsa.applicable ? (r.hfsa.eligibilityOverall ? 'PASS' : 'FAIL') : 'n/a', (r.hfsa.eligiblePctBp / 100).toFixed(2) + '%', r.hfsa.eligibleCount + ' of ' + r.hfsa.allCount + ' employees'],
      ['§105(h)(4) benefits', r.hfsa.applicable ? (r.hfsa.benefitsPass ? 'PASS' : 'FAIL') : 'n/a', '', r.hfsa.maxLimitCheck === false ? 'higher maximum for HCIs' : ''],
      ['§105(h)(7) excess reimbursement', r.hfsa.applicable ? (r.hfsa.totalExcessCents / 100).toFixed(2) : 'n/a', '', r.hfsa.excess.map(function (x) { return x.id + ' ' + (x.excessCents / 100).toFixed(2); }).join('; ')],
      ['§125(j) simple plan', r.simple.tested ? (r.simple.exempt ? 'EXEMPT' : 'NOT MET') : 'not tested', '', ''],
      ['§125(i) Health FSA limit', r.limitsCheck.hfsaOver.length ? 'OVER LIMIT' : 'OK', (r.limitsCheck.hfsaTotalExcessCents / 100).toFixed(2), 'limit ' + (r.limitsCheck.hfsaLimitCents / 100).toFixed(2)]
    ];
    return rows.map(function (x) { return x.map(csvCell).join(','); }).join('\n') + '\n';
  }
  function reclassCSV() {
    var r = state.result; if (!r) return '';
    var rows = [['Employee ID', 'HCI', 'Key', 'Qualified benefits', 'Section 125(b)(1) HCP amount', 'Section 125(b)(2) key amount', 'Total includible', 'Reason']];
    r.reclassification.forEach(function (x) {
      rows.push([x.id, x.hci ? 'Y' : 'N', x.key ? 'Y' : 'N', (x.qualifiedBenefitsCents / 100).toFixed(2), (x.hcpSection125b1Cents / 100).toFixed(2), (x.keySection125b2Cents / 100).toFixed(2), (x.totalCents / 100).toFixed(2), x.reasons.join('; ')]);
    });
    rows.push(['TOTAL', '', '', '', '', '', (r.overall.reclassTotalCents / 100).toFixed(2), '']);
    return rows.map(function (x) { return x.map(csvCell).join(','); }).join('\n') + '\n';
  }
  function hfsaCSV() {
    var r = state.result; if (!r) return '';
    var rows = [['Employee ID', 'HCI reasons', 'Health FSA reimbursed', 'Discriminatory benefit', 'Coverage excess', 'Excess reimbursement']];
    r.hfsa.excess.forEach(function (x) {
      rows.push([x.id, x.reasons.join('; '), (x.paidCents / 100).toFixed(2), (x.discriminatoryBenefitCents / 100).toFixed(2), (x.coverageExcessCents / 100).toFixed(2), (x.excessCents / 100).toFixed(2)]);
    });
    rows.push(['TOTAL', '', '', '', '', (r.hfsa.totalExcessCents / 100).toFixed(2)]);
    return rows.map(function (x) { return x.map(csvCell).join(','); }).join('\n') + '\n';
  }
  function resultsJSON() {
    return JSON.stringify(state.result, null, 1);
  }

  function renderReports(r) {
    var sum = $('reportSummary'); clear(sum);
    sum.appendChild(h('p', { class: 'note', text: 'Report pack: the print button saves the Test results and Reclassification & fixes panels as a PDF with your browser’s print dialog. The CSV files hold the one-page testing summary, the taxable reclassification schedule, the §105(h) excess reimbursement worksheet and the full results JSON.' }));
  }

  /* ── sticky bar ── */
  function renderSticky(r) {
    var bar = $('stickyBar');
    bar.hidden = false;
    bar.className = 'stickybar ' + (r.overall.pass ? 'pass' : 'fail');
    $('stickyTitle').textContent = '§125 ' + (r.overall.pass ? 'PASS' : 'FAIL') + (r.simple.exempt ? ' (simple plan)' : '');
    $('stickyValue').textContent = 'Key ' + pct(r.keyConcentration.ratioBp) + ' · ' + (r.cb.pass ? 'C&B PASS' : 'C&B FAIL');
    $('stickySub').textContent = 'Eligibility ' + pct(r.eligibility.ratioBp) + ' · DCFSA ' + (r.dcfsa.applicable ? pct(r.dcfsa.avg55.ratioBp) : 'n/a') + ' · §105(h) ' + (r.hfsa.applicable ? (r.hfsa.pass ? 'PASS' : 'FAIL') : 'n/a');
  }

  /* ───────────── wiring ───────────── */
  function wire() {
    if ($('btnSampleHero')) $('btnSampleHero').addEventListener('click', function () {
      loadSample();
      var el = $('workbench'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('btnSample').addEventListener('click', loadSample);
    $('btnChoose').addEventListener('click', function () { $('fileInput').click(); });
    $('fileInput').addEventListener('change', function (e) { if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]); e.target.value = ''; });
    var dz = $('dropZone');
    dz.addEventListener('click', function () { $('fileInput').click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); }); });
    dz.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });
    $('btnPasteToggle').addEventListener('click', function () {
      var w = $('pasteWrap'); var open = w.classList.toggle('hidden') === false;
      $('btnPasteToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $('btnParsePaste').addEventListener('click', function () {
      var txt = $('pasteBox').value || '';
      if (!txt.trim()) { $('pasteMsg').textContent = 'Paste some cells first.'; return; }
      try {
        var parsed = CENSUS.parseDelimited(txt);
        var table = CENSUS.prepareTable(parsed.rows, { planYear: Number(state.plan.year) });
        if (!table.rows.length) { $('pasteMsg').textContent = 'No data rows found in the pasted cells.'; return; }
        state.loadedYear = Number(state.plan.year);
        loadTable(table, 'Pasted table');
        $('pasteMsg').textContent = table.rows.length + ' rows parsed.';
        setTab('census');
      } catch (err) { $('pasteMsg').textContent = 'Could not parse: ' + err.message; }
    });

    PLAN_FIELDS.forEach(function (f) {
      var el = $(f[0]); if (!el) return;
      el.addEventListener('change', readPlanFromForm);
      if (el.type === 'number' || el.type === 'text') el.addEventListener('input', readPlanFromForm);
    });
    $('btnToPlan').addEventListener('click', function () { setTab('plan'); });
    $('btnPlanDefault').addEventListener('click', function () {
      var keepYear = state.plan.year;
      state.plan = Object.assign({}, NDT.DEFAULT_PLAN, { year: keepYear });
      syncFormFromPlan(); rebuildEmployees(); run();
    });
    $('stickyGo').addEventListener('click', function () { setTab(state.result ? 'results' : 'census'); var el = $('workbench'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

    $('btnPrint').addEventListener('click', function () {
      ['results', 'fixes'].forEach(function (t) { $('panel-' + t).hidden = false; });
      window.print();
    });
    $('btnCsvSummary').addEventListener('click', function () { if (state.result) download('sec125-ndt-summary-' + state.plan.year + '.csv', summaryCSV()); });
    $('btnCsvReclass').addEventListener('click', function () { if (state.result) download('sec125-ndt-reclassification-' + state.plan.year + '.csv', reclassCSV()); });
    $('btnCsvHfsa').addEventListener('click', function () { if (state.result) download('sec125-ndt-105h-excess-' + state.plan.year + '.csv', hfsaCSV()); });
    $('btnCsvJson').addEventListener('click', function () { if (state.result) download('sec125-ndt-results-' + state.plan.year + '.json', resultsJSON(), 'application/json'); });

    D.body.addEventListener('beforeprint', function () {
      if (!state.result) return;
      ['results', 'fixes'].forEach(function (t) { $('panel-' + t).hidden = false; });
    });
  }

  function init() {
    wireTabs(); wire();
    syncFormFromPlan();
    setTab('census');
    var sb = $('stickyBar'); sb.hidden = true;
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();
