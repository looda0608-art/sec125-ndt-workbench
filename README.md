# §125 Cafeteria Plan Nondiscrimination Testing Workbench (2026–2027)

Free, browser-local §125 cafeteria plan nondiscrimination testing workbench. Load an employee census (CSV or XLSX) and get §125(e) highly compensated individual and §416(i) key employee screening, the Prop. Treas. Reg. §1.125-7(b) eligibility test against the §1.410(b)-4 safe / unsafe harbor percentages, the §125(b)(2) 25% key employee concentration test, the §125(c) contributions and benefits test with the §125(g)(2) health benefit safe harbor and the §1.125-7(f) premium-only-plan safe harbor, the §129(d) DCFSA 25% owner and 55% average benefits tests with the §129(a)(2) limit, the §105(h) Health FSA eligibility test, benefits test and per-individual excess reimbursement, the §125(j) simple cafeteria plan check, the §125(i) health FSA limit, and the taxable reclassification schedule with what-if reductions.

Live: https://loodatools.com/sec125-ndt-workbench/

## Privacy
Everything runs in the browser tab. SSN and employee-name columns are dropped at parse time; DOB is converted to age at 12/31 and discarded; no network request carries census data. All data rendering uses `textContent` (no `innerHTML` with data).

## Files
- `index.html` — page, SEO meta, FAQ JSON-LD (14 Q&As, identical to the visible `<details>`), GA4 (`G-T49T0RE5WC`), AdSense (`ca-pub-7997746626451818`), 2 hidden `.ad-slot` placeholders, `<details class="basis">`, ltb quickbar, update log
- `engine.js` — pure calculation engine (browser, QuickJS): limits, HCI/key/HCE classification, eligibility, key 25%, contributions & benefits, DCFSA, §105(h), simple plan, statutory limits, reclassification
- `census-parser.js` — shared census CSV/XLSX parser, header auto-mapping, privacy filter (SSN/name/DOB), age computation
- `sample-data.js` — the 25-employee sample company (`Load Sample Company CSV (25 Employees)`)
- `app.js` — UI: 5 tabs, column mapping, live re-run, downloads (testing summary CSV, reclassification CSV, §105(h) excess CSV, results JSON), print report, mobile sticky verdict bar
- `vendor/xlsx.full.min.js` — SheetJS 0.20.3 (vendored locally for XLSX import; no CDN call)
- `style.css`, `og.png`, `robots.txt`, `sitemap.xml`, `404.html`

## Tests (from `work/sec125-ndt-workbench/`)
```
python3 run_tests_quickjs.py       # 388 engine + parser assertions (QuickJS)
python3 tests/crosscheck.py        # independent Fraction-based Python recomputation, 16,836 comparisons, 0 mismatches
python3 tests/verify_browser.py    # Playwright desktop 1280×800 + mobile 390×844, 182 checks
python3 tests/verify_live.py       # live check after deploy
```
