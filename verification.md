# Verification — v0.1.0

26 December 2026. All fixtures synthetic; offline execution only.

## Pass 1: automated core and CLI

`npm test` (Node 24.24.0, Linux): 18 tests passed, zero failed, zero skipped. Includes provider rule differentiation, reference graph cycles and shared references, escaped paths, literal values, bounded bytes/nodes/depth/findings, invalid input and malformed constraints, deterministic output, exit statuses and gate behavior. Repeated after final source change: 18/18.

`node build.mjs`: rebuild produced identical SHA-256:
`244979ec580934fd037d8cbe5e4a005f680a5d11e9c24cc990ed4ecebec4b467`.

## Pass 2: real browser user journeys

Python Playwright with Chromium 158 (headless; custom executable in QA environment). Desktop 1440 × 1080 and narrow mobile viewport 390 × 844. Both opened the actual standalone HTML via file URL.

```text
PASS desktop: load, profile/severity filters, local file, download, invalid input, escaped field, clear, no overflow/network/page errors
PASS mobile: load, profile/severity filters, local file, download, invalid input, escaped field, clear, no overflow/network/page errors
```

Actual JSON download parsed and matched all four profiles; an HTML-like property name was shown as text and no image element was created. No HTTP(S) requests or uncaught page errors observed. Desktop screenshot captured from this run. Initial browser launches needed headless compatibility flags and separate Chromium processes for each viewport; final run passed.

## Not verified

Live provider API enforcement, production schemas, complete JSON Schema validation, other browser engines, assistive technology or real mobile hardware. CI is prepared for Node 20/22/24 but remote execution is not claimed. A clean report does not imply live acceptance or semantic validity.
