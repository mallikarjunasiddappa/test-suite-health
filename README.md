# test-suite-health

Finds the test cases in a large suite that are **protecting nothing** — assertions that cannot
fail, coverage that has been switched off for months while everyone assumed it was running, and
duplicates — and reports them with evidence, sorted by risk.

It never recommends deleting anything. That constraint shaped the whole design, and section
["What it refuses to do"](#what-it-refuses-to-do) is the part worth reading.

```
npm install && npm run demo
```

---

## The question everyone asks, and why it is the wrong one

The obvious way to deal with a bloated test suite is to ask **"which of these cases are still
relevant?"** — usually by comparing each case against the currently active user stories and
recommending the unmatched ones for deletion.

It is an appealing approach and it is wrong in a specific, dangerous way.

**A regression test maps to no active story precisely because that code has not changed.** A case
covering a refund edge path written three years ago matches nothing in this sprint — not because it
is obsolete, but because nobody has touched refunds. It is the test that catches you when somebody
finally does.

Classify it as obsolete, delete it, and the failure is **silent and delayed**. Nobody notices for
eighteen months, and by then the connection back to the deletion is long gone.

Relevance is also unmeasurable. It has no ground truth to check an answer against, so a tool built
on it cannot be tested — only believed.

## The question this asks instead

> **What is this test currently protecting?**

That is measurable. A test protects nothing if it cannot fail, if something else already covers the
same thing, if the behaviour it describes no longer exists, or if it has been suppressed for months
while the coverage report kept counting it.

None of those need a guess about relevance. All of them are computable from source, link records
and run history.

---

## What it produces

Real output from `npm run demo`, trimmed:

```markdown
## 1. Headline

Of 4 cases: 25% healthy, 1 protecting nothing, 1 suppressed, 1 duplicates, 0 stale, 0 orphaned.

**1 test. 412 total executions. Zero possible failures.**

## 2. Protecting nothing

- **C-1** - Refund over 30 days is rejected _(risk 21.7, high)_
  - tests/refund.spec.ts - line 6: expect(true).toBe(true)
  - Action: fix-assertion

## 3. Coverage you think you have and do not

- **C-2** - Login with an expired password - skipped, duration unknown _(risk 6, high)_
  - Action: unquarantine-or-accept-gap

## 5. Consolidation candidates

- **C-1** and **C-4** - 91% overlap. Suggested survivor: C-4.
  - Shared terms: choose, days, explanation, older, order, over, refund, rejected
  - Action: consolidate and archive. Nothing here is deleted.
```

Two of those lines are the reason the report gets read rather than filed.

**"412 executions, zero possible failures."** A test that has never failed *and* whose assertion
cannot fail is not good regression coverage — it is a placebo that costs CI minutes and buys
confidence it has not earned. Producing that number requires reading the assertions, not the
titles, which is why a relevance-based tool cannot produce it.

**"Uncovered since April."** A permanently quarantined test is worse than a deleted one. A deleted
test is a *known* gap. A quarantined test is an *unknown* gap: the case still exists in the test
management tool, the coverage report still counts it, and everyone believes that path is tested.
Every mature suite has several. Almost nobody measures the duration.

---

## The six signals

| # | Signal | Source |
|---|--------|--------|
| 1 | The assertion cannot fail | Static analysis of the spec files |
| 2 | Duplicate coverage | Corpus-wide token overlap between case texts |
| 3 | The requirement is gone | Traceability `ORPHANED_CASE` / `ORPHANED_TEST` |
| 4 | The requirement changed after the test was written | Traceability drift states |
| 5 | Suppressed — quarantined, skipped or `fixme` | Quarantine records plus the same static parse |
| 6 | Execution history — never run, or never failed | Test management run history |

Signals 3, 4 and 5 arrive as data you supply — they come from whatever traceability and quarantine
records your pipeline already keeps ([`src/types.ts`](src/types.ts) defines the shapes, which are
plain structural interfaces, so anything matching them works). Signals 1, 2 and 6 are computed
here.

### Signal 1 is not a pull-request guard

The common tool in this space is diff-based: it takes the old and new content of a changed spec
file and reports assertions **weakened during the change**. That is a good guardrail and worth
having.

It also cannot answer this question. A test that was born unfailable three years ago and has not
been touched since produces no diff, and therefore no finding — and that is exactly the test this
report is looking for. **A guard on change is blind to a defect that has always been there.**

So [`detectUnfailableAssertions.ts`](src/detectUnfailableAssertions.ts) asks, of every test block:

- Is there any `expect()` at all?
- Is every assertion swallowed by a `try/catch` that does not rethrow, or by a `.catch()`?
- Is every assertion **tautological** — both sides literal, so the outcome was decided when the
  file was saved? `expect(true).toBe(true)`, `expect(1).toBeGreaterThan(0)`.

---

## The seven verdicts

| Verdict | Meaning | Action |
|---------|---------|--------|
| `PROTECTING_NOTHING` | The assertion cannot fail | fix the assertion |
| `SUPPRESSED` | Quarantined, skipped or `fixme`, and for how long | unquarantine, or accept the gap explicitly |
| `ORPHANED` | The requirement it traced to is gone | verify with a person, then archive |
| `STALE` | The requirement changed after the test was written | review against the current requirement |
| `DUPLICATE` | Substantially the same coverage as another case | consolidate |
| `COLD_BUT_LOAD_BEARING` | Never failed, matches no active work — but its assertion is real and it covers a high-risk area | **keep, and say why** |
| `HEALTHY` | Runs, can fail, has failed at least once, traces to a live requirement | none |

A case usually matches several signals at once, so the verdicts have a strict precedence and every
matched signal still appears in `reasons` — the report shows one action per row, because a row with
three actions gets none of them done.

`PROTECTING_NOTHING` ranks first, above even a suppressed test: a quarantined test at least appears
on a quarantine list somewhere, whereas a passing placebo appears nowhere. It runs, it goes green,
and it is producing active false confidence in CI.

`COLD_BUT_LOAD_BEARING` exists specifically to be the answer to *"no active story mentions it, so
remove it."* A test that has run 340 times without failing on a payments path is either excellent
regression coverage or a placebo — and signal 1 is what tells you which.

---

## What it refuses to do

Each of these was a decision to produce *less*, and each one is why the output can be trusted.

**It never outputs "Remove".** [`RecommendedAction`](src/classify.ts) has no `delete` member, so the
refusal is enforced by the compiler rather than by discipline. The failure mode of a wrong deletion
is silent and delayed; the failure mode of a wrong review recommendation is that somebody ignores
it. Those are not comparable.

**Weak assertions are not called placebos.** A test whose assertions are all `toBeVisible` /
`toBeAttached` is flagged separately as `weakOnly` and never as protecting-nothing. A `toBeVisible`
*can* fail — the element can be missing. One false accusation in the top twenty rows is how a
report stops being opened.

**Ambiguity is refused rather than guessed.** A link with no test title pointing at a file holding
three tests produces no verdict and a warning. Guessing would attach "this assertion is a placebo"
to a *named* test somebody wrote, and be wrong two times in three.

**An unknown date is never rendered as zero.** A `test.skip` records no start date anywhere; only
git history knows. `SuppressionState.since` is therefore `string | null`, and the report prints
"duration unknown" rather than "0 days". Dropping the finding entirely would restore exactly the
false confidence the report exists to remove.

**Risk is configured, never inferred.** One organisation's "billing" is another's "core". Area
weights are supplied per project; `SUGGESTED_AREA_WEIGHTS` is a starting point to copy, not a
default that is applied to you. An unconfigured case can never reach the high band, which means the
"keep this, it is protecting something important" verdict can never rest on a guess.

**Every run says what it did not check.** [`NOT_CHECKED`](src/buildReport.ts) is a frozen constant
printed on every report — that nothing was executed, that a static parse cannot tell a real
assertion from one checking its own mock, that duplicate detection is word overlap and not semantic
comparison. It is not modesty. It is what stops a reader over-trusting the rest, and it is exactly
what the relevance-based approach omits.

---

## Design

Seven modules, each a pure function. No filesystem, no network, no `Date.now()` — `now` is always a
parameter.

```
parseSpecFile          source text          ->  test blocks
analyseSpecFiles       test blocks          ->  can each test fail?
findDuplicateCoverage  case text            ->  measured duplicate pairs
scoreAllRisk           areas + run counts   ->  risk scores and bands
collectSignals         all of the above     ->  one record per case
classifyCase           one record           ->  one verdict and one action
buildReport            verdicts + scores    ->  the report
```

Only `parseSpecFile` touches an AST. Everything downstream takes plain data, which is why the
arguments worth having — what counts as a duplicate, what outranks what, when to refuse — are all
testable without standing up a parser, a test management tool, or a clock.

`buildReport` and `renderReportMarkdown` are separate for the same reason: every decision about
which rows appear and in what order is made in the structured half, where a test can assert on it.
The renderer only formats. A report whose ordering logic lives inside string concatenation cannot be
tested, and this is a report that will be argued with.

**162 tests**, run with the Node built-in test runner. Several of them exist to pin down a refusal
rather than a feature — that no verdict ever recommends deleting anything, that an unconfigured risk
band cannot produce `COLD_BUT_LOAD_BEARING`, that a shared spec file with an ambiguous link is not
guessed at.

## Running it

```bash
npm install
npm test        # 162 tests
npm run demo    # the full pipeline over inline fixtures
npm run typecheck
```

Requires Node 20 or newer. One runtime dependency: `ts-morph`, for the parser.

## Origin

Extracted from a larger private Playwright/TypeScript quality pipeline, rewritten to stand alone.
The spec parser here is purpose-built for these six signals rather than lifted from that codebase,
and the surrounding types are declared structurally so the library drops into a pipeline that models
traceability and quarantine differently.

Run-history ingestion is deliberately not included: every test management tool exposes it
differently, so `CaseExecutionInput` is the interface an adapter fills.

## Licence

MIT
