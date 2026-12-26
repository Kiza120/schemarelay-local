# SchemaRelay Local

**Preflight for structured JSON outputs across AI providers.** Find rejection risks and silently weakened schema constraints before you switch models or deploy a new response contract.

![SchemaRelay Local screenshot using synthetic example](dashboard.png)

## Why it exists

A valid JSON Schema is not necessarily a valid structured-output schema. OpenAI, Claude and Gemini each document different subsets or interpretations of the standard. For example, an optional object property can cause strict OpenAI validation to fail; Claude can accept some length constraints without enforcing them; Gemini can treat an exclusive union as non-exclusive.

This is not a new problem: [Google's Python SDK issue #660](https://github.com/googleapis/python-genai/issues/660) records a real-world cross-provider schema complexity error. Existing SDKs, including [OpenAI's structured-output helpers](https://github.com/openai/openai-node/blob/main/docs/structured-outputs.md), already offer provider-specific conversion. SchemaRelay complements those tools with a **local cross-provider comparison** that separates probable rejection from semantics loss, and does not quietly remove application constraints. Historical reports show a practical integration pain point, not proof that those tickets remain unresolved or that this tool is unique.

## Quick start

No dependencies, server or API keys needed. Download and open [index.html](index.html) directly in a modern browser. Paste a raw JSON Schema, import a UTF-8 JSON file, or load either synthetic example. Inspect results by provider and severity, then download the complete JSON diagnostics report. The generated HTML contains the same analysis engine as the CLI.

For CI, use Node.js 20+:

```sh
node cli.mjs example.json
node cli.mjs example.json --provider claude --gate
node cli.mjs portable.json --gate-all
```

| Mode | Exit status |
|---|---|
| Report only | 0 if analyzed; 1 if input or invocation invalid |
| `--gate` | 2 for blocker, weakened findings or truncation |
| `--gate-all` | 2 for any finding or truncation |
| `--provider` | all, openai, openai-ft, claude or gemini |

A **blocker** is a documented unsupported feature or checked malformed structure; a **weakened** finding flags a documented semantic change or ignored constraint; **review** flags uncertain or unprofiled features. Zero findings means only that this limited checker found nothing, not that the provider will accept the schema.

## Profiles and sources

Snapshot checked on 26 December 2026. Target the exact model/API documentation, not the broad brand name.

| Profile | Primary documentation | Checked examples |
|---|---|---|
| OpenAI strict general | [Structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) | Object root, mandatory declared keys, closed objects, unsupported composition, enum/string budget, approximate nesting |
| OpenAI fine-tuned | [Fine-tuned restrictions](https://developers.openai.com/api/docs/guides/structured-outputs) | General rules and additional numeric/string/array restrictions |
| Claude current raw JSON output | [Schema rules](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules) | Closed objects, references and recursion, composition, regex features, string/number/array constraints |
| Gemini Interactions API | [Structured output](https://ai.google.dev/gemini-api/docs/structured-output) | Ignored constraints, union behavior, complexity heuristic |

The `example.json` sample yields 18 cross-profile findings. These are counts of diagnostics, not unique faults. `portable.json` is a deliberately simplified example and passes all checked rules; it does **not** implement the same semantic contract as the first example. No automatic rewrites are offered because converting optional fields into nullable required fields, stripping bounds or changing exclusive unions alters behavior.

## Architecture

```text
             pasted / local JSON
                     |
             bounded parser
                     |
       schema locations + reference graph
                     |
           per-profile rule checks
                     |
             structured report
              /             \
       CLI + exit code     HTML filters + download
```

`core.mjs` is a pure analysis function shared by both interfaces. `build.mjs` embeds it into the browser file, including the two synthetic examples. Rebuild and test:

```sh
node build.mjs
npm test
# Optional real browser interaction checks:
python -m pip install playwright
python -m playwright install chromium
python browser_test.py
```

Use `CHROMIUM_PATH` to select an existing compatible Chromium headless executable. See [verification.md](verification.md) for what was actually tested.

## Security and limits

- No network, external scripts, local storage, telemetry or model calls; the HTML has a restrictive Content Security Policy. The tool does not resolve remote references.
- Files and text are bounded to 256 KiB; the schema walk is limited to 3,000 nodes, 64 inline schema edges and 2,500 findings. Truncated results fail the gate.
- No evaluation of user-supplied regex or schema code. Output rendering uses text nodes; exported reports can still expose property names in paths.
- Partial structural linting, **not** a JSON Schema validator. It does not validate JSON instances, resolve nested reference scopes/anchors, detect duplicate JSON member keys, or fully model satisfiability. Unsupported/unprofiled dialect keywords may only produce a review warning.
- The nesting counter measures inline edges (including definition storage), not actual compiled provider depth. Gemini's complexity threshold is a local review heuristic, not a published provider threshold. SDK schema transforms, older model behavior, live acceptance, rate limits and actual generated-output fidelity have not been tested.
- Continue to validate every response against the original business contract in your application, and use real provider integration tests before relying on any change.

## Project status

v0.1.0, experimental portfolio tool. All examples are synthetic. AI assisted research, implementation, documentation and testing; not a provider endorsement or certification. Contributions should include a primary documentation source, a reproducible fixture, and a regression test for new rules.
