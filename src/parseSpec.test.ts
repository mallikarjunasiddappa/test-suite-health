import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSpecFile, classifyMatcher, MATCHER_STRENGTH } from './parseSpec';

function spec(body: string): string {
  return `import { test, expect } from '@playwright/test';\n\n${body}\n`;
}

test('a test declaration is found with its title and body lines', () => {
  const blocks = parseSpecFile(
    spec("test('checkout total is correct', async ({ page }) => {\n  await page.goto('/');\n});"),
  );
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].title, 'checkout total is correct');
  assert.ok(blocks[0].bodyEndLine > blocks[0].bodyStartLine);
});

test('test.skip and test.fixme are distinguished from each other', () => {
  const skipped = parseSpecFile(spec("test.skip('a', async () => {});"));
  const fixme = parseSpecFile(spec("test.fixme('a', async () => {});"));
  assert.equal(skipped[0].isSkipped, true);
  assert.equal(skipped[0].isFixme, false);
  assert.equal(fixme[0].isFixme, true);
  assert.equal(fixme[0].isSkipped, false);
});

test('a computed title is skipped rather than recorded as a guess', () => {
  // A title built at runtime cannot be matched back to a test management case, and recording it
  // under the wrong key would attach a verdict to the wrong case.
  assert.deepEqual(parseSpecFile(spec('test(`case ${id}`, async () => {});')), []);
  assert.deepEqual(parseSpecFile(spec('test(title, async () => {});')), []);
});

test('test.describe and other helpers are not mistaken for tests', () => {
  const blocks = parseSpecFile(
    spec("test.describe('a group', () => {\n  test('inner', async () => {});\n});"),
  );
  assert.deepEqual(
    blocks.map((b) => b.title),
    ['inner'],
  );
});

test('an assertion records its subject, matcher and strength', () => {
  const blocks = parseSpecFile(
    spec("test('a', async ({ page }) => {\n  await expect(page.locator('#t')).toHaveText('x');\n});"),
  );
  const [assertion] = blocks[0].assertions;
  assert.equal(assertion.subjectText, "page.locator('#t')");
  assert.equal(assertion.matcher, 'toHaveText');
  assert.equal(assertion.strength, 'strict');
  assert.equal(assertion.negated, false);
});

test('a negated assertion is flagged, and .not is not mistaken for the matcher', () => {
  const blocks = parseSpecFile(
    spec("test('a', async ({ page }) => {\n  await expect(page.locator('#t')).not.toBeVisible();\n});"),
  );
  const [assertion] = blocks[0].assertions;
  assert.equal(assertion.matcher, 'toBeVisible');
  assert.equal(assertion.negated, true);
});

test('resolves and rejects links do not hide the real matcher', () => {
  const blocks = parseSpecFile(
    spec("test('a', async () => {\n  await expect(load()).resolves.toBe(3);\n});"),
  );
  assert.equal(blocks[0].assertions[0].matcher, 'toBe');
});

test('an assertion inside a non-rethrowing catch is flagged as swallowed', () => {
  const blocks = parseSpecFile(
    spec(
      "test('a', async ({ page }) => {\n" +
        '  try {\n' +
        "    await expect(page.locator('#t')).toHaveText('x');\n" +
        '  } catch (error) {\n' +
        "    console.log('ignored', error);\n" +
        '  }\n' +
        '});',
    ),
  );
  assert.equal(blocks[0].assertions[0].wrappedInTryCatch, true);
});

test('a catch that rethrows does not count as swallowing', () => {
  const blocks = parseSpecFile(
    spec(
      "test('a', async ({ page }) => {\n" +
        '  try {\n' +
        "    await expect(page.locator('#t')).toHaveText('x');\n" +
        '  } catch (error) {\n' +
        '    throw error;\n' +
        '  }\n' +
        '});',
    ),
  );
  assert.equal(blocks[0].assertions[0].wrappedInTryCatch, false);
});

test('a try/catch outside the test callback does not swallow assertions inside it', () => {
  // The walk stops at the nearest function boundary. Without that, an enclosing try would flag
  // every assertion in every callback it contains.
  const blocks = parseSpecFile(
    'try {\n' +
      "  test('a', async ({ page }) => {\n" +
      "    expect(page.url()).toBe('/x');\n" +
      '  });\n' +
      '} catch (error) {\n' +
      "  console.log('ignored', error);\n" +
      '}\n',
  );
  assert.equal(blocks[0].assertions[0].wrappedInTryCatch, false);
});

test('an assertion chained to .catch() is flagged', () => {
  const blocks = parseSpecFile(
    spec("test('a', async ({ page }) => {\n  await expect(page.locator('#t')).toHaveText('x').catch(() => {});\n});"),
  );
  assert.equal(blocks[0].assertions[0].wrappedInCatchCall, true);
});

test('a call that is not expect() is not collected', () => {
  const blocks = parseSpecFile(
    spec("test('a', async ({ page }) => {\n  await page.locator('#t').click();\n  assertThing(1).toBe(1);\n});"),
  );
  assert.deepEqual(blocks[0].assertions, []);
});

test('every test in a file is parsed, in source order', () => {
  const blocks = parseSpecFile(
    spec("test('first', async () => {});\n\ntest('second', async () => {});"),
  );
  assert.deepEqual(
    blocks.map((b) => b.title),
    ['first', 'second'],
  );
});

test('an unlisted matcher is neither strict nor weak', () => {
  assert.equal(classifyMatcher('toHaveScreenshot'), null);
  assert.equal(classifyMatcher('toBe'), 'strict');
  assert.equal(classifyMatcher('toBeVisible'), 'weak');
});

test('the matcher table cannot be mutated by a caller', () => {
  assert.throws(() => {
    (MATCHER_STRENGTH as Record<string, 'strict'>).toBe = 'strict';
  });
});

test('an empty file parses to nothing rather than throwing', () => {
  assert.deepEqual(parseSpecFile(''), []);
});
