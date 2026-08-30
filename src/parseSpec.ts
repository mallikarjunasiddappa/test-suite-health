import { ArrowFunction, CallExpression, FunctionExpression, Node, Project, SyntaxKind } from 'ts-morph';

/**
 * The only part of this project that reads source code.
 *
 * Everything downstream - the verdicts, the risk weighting, the report - takes the plain data
 * structures below and never touches an AST again. That separation is deliberate: parsing is the
 * part that breaks when Playwright changes, and judgement is the part worth arguing about. Keeping
 * them apart means the arguments can be tested without a parser in the way.
 */

export type MatcherStrength = 'strict' | 'weak';

/**
 * Matcher name -> strength.
 *
 * Data, not branching logic, so extending it is a one-line change rather than a code review.
 * "Strict" means the matcher checks a specific value; "weak" means it checks only that something
 * exists. An unlisted matcher is neither - `classifyMatcher` returns null rather than guessing,
 * because a wrong guess here silently changes a verdict downstream.
 */
export const MATCHER_STRENGTH: Readonly<Record<string, MatcherStrength>> = Object.freeze({
  // Checks a specific or exact value.
  toBe: 'strict',
  toEqual: 'strict',
  toStrictEqual: 'strict',
  toHaveText: 'strict',
  toContainText: 'strict',
  toHaveValue: 'strict',
  toHaveCount: 'strict',
  toHaveURL: 'strict',
  toHaveTitle: 'strict',
  toHaveAttribute: 'strict',
  toBeChecked: 'strict',

  // Checks existence or presence only.
  toBeVisible: 'weak',
  toBeAttached: 'weak',
  toBeInViewport: 'weak',
  toBeEnabled: 'weak',
  toBeDisabled: 'weak',
  toBeEmpty: 'weak',
  toBeTruthy: 'weak',
  toBeFalsy: 'weak',
  toBeDefined: 'weak',
  toBeGreaterThan: 'weak',
  toBeLessThan: 'weak',
});

/** null for a matcher not in the table - neither strict nor weak, and not guessed. */
export function classifyMatcher(matcherName: string): MatcherStrength | null {
  return MATCHER_STRENGTH[matcherName] ?? null;
}

export interface AssertionInfo {
  /** The expression inside `expect(...)`, whitespace-normalised. */
  subjectText: string;
  matcher: string;
  negated: boolean;
  strength: MatcherStrength | null;
  line: number;
  /** The whole assertion call, whitespace-normalised. Quoted as evidence in the report. */
  text: string;
  /** Inside a `try` whose `catch` does not rethrow, so a failure is swallowed. */
  wrappedInTryCatch: boolean;
  /** Chained to `.catch(...)`, so a failure is swallowed. */
  wrappedInCatchCall: boolean;
}

export interface TestBlock {
  title: string;
  bodyStartLine: number;
  bodyEndLine: number;
  /** Declared as `test.skip('title', ...)`. Conditional in-body skips are out of scope. */
  isSkipped: boolean;
  /** Declared as `test.fixme('title', ...)`. */
  isFixme: boolean;
  assertions: AssertionInfo[];
}

function normalise(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function declarationKind(call: CallExpression): 'test' | 'skip' | 'fixme' | null {
  const expression = call.getExpression();
  if (Node.isIdentifier(expression) && expression.getText() === 'test') return 'test';
  if (!Node.isPropertyAccessExpression(expression)) return null;

  const base = expression.getExpression();
  if (!Node.isIdentifier(base) || base.getText() !== 'test') return null;

  const name = expression.getName();
  if (name === 'skip') return 'skip';
  if (name === 'fixme') return 'fixme';
  return null;
}

function titleArgument(call: CallExpression): string | null {
  const first = call.getArguments()[0];
  if (!first) return null;
  if (Node.isStringLiteral(first) || Node.isNoSubstitutionTemplateLiteral(first)) {
    return first.getLiteralText();
  }
  // A computed title (a template with substitutions, a variable) cannot be matched back to a test
  // management case, so the block is skipped rather than recorded under a title that is a guess.
  return null;
}

type TestCallback = ArrowFunction | FunctionExpression;

function callbackArgument(call: CallExpression): TestCallback | null {
  const args = call.getArguments();
  const last = args[args.length - 1];
  if (!last) return null;
  return Node.isArrowFunction(last) || Node.isFunctionExpression(last) ? last : null;
}

/**
 * True when the assertion sits in a `try` whose `catch` never rethrows.
 *
 * The walk stops at the nearest function boundary: a `try` in an enclosing function does not
 * swallow anything thrown from a callback that runs elsewhere, and treating it as if it did would
 * flag correct tests.
 */
function swallowedByTryCatch(call: CallExpression): boolean {
  let node: Node | undefined = call.getParent();
  while (node) {
    if (Node.isBlock(node)) {
      const parent = node.getParent();
      if (Node.isTryStatement(parent) && parent.getTryBlock() === node) {
        const catchClause = parent.getCatchClause();
        if (catchClause) {
          const rethrows =
            catchClause.getBlock().getDescendantsOfKind(SyntaxKind.ThrowStatement).length > 0;
          if (!rethrows) return true;
        }
      }
    }
    if (Node.isArrowFunction(node) || Node.isFunctionExpression(node)) break;
    node = node.getParent();
  }
  return false;
}

/** True for `expect(x).toBe(y).catch(...)` - the rejection is handled, so the test still passes. */
function swallowedByCatchCall(call: CallExpression): boolean {
  const parent = call.getParent();
  if (!parent || !Node.isPropertyAccessExpression(parent)) return false;
  if (parent.getName() !== 'catch') return false;
  return Node.isCallExpression(parent.getParent());
}

/**
 * Every `expect(subject)....matcher(...)` call inside a node.
 *
 * Walks the property-access chain back to its root so that `.not`, `.resolves` and `.rejects`
 * links are seen rather than mistaken for the matcher itself.
 */
function findAssertions(root: Node): AssertionInfo[] {
  const found: AssertionInfo[] = [];

  for (const call of root.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const expression = call.getExpression();
    if (!Node.isPropertyAccessExpression(expression)) continue;

    let current: Node = expression;
    const chain: string[] = [];
    while (Node.isPropertyAccessExpression(current)) {
      chain.unshift(current.getName());
      current = current.getExpression();
    }
    if (!Node.isCallExpression(current)) continue;

    const base = current.getExpression();
    if (!Node.isIdentifier(base) || base.getText() !== 'expect') continue;

    const matcher = chain[chain.length - 1];
    if (!matcher) continue;

    const subject = current.getArguments()[0];
    if (!subject) continue;

    found.push({
      subjectText: normalise(subject.getText()),
      matcher,
      negated: chain.includes('not'),
      strength: classifyMatcher(matcher),
      line: call.getStartLineNumber(),
      text: normalise(call.getText()),
      wrappedInTryCatch: swallowedByTryCatch(call),
      wrappedInCatchCall: swallowedByCatchCall(call),
    });
  }

  return found;
}

/** Parses one spec file's source into its test blocks. No filesystem access. */
export function parseSpecFile(sourceText: string, fileName = 'file.spec.ts'): TestBlock[] {
  const project = new Project({ useInMemoryFileSystem: true });
  const sourceFile = project.createSourceFile(fileName, sourceText, { overwrite: true });

  const blocks: TestBlock[] = [];
  for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const kind = declarationKind(call);
    if (!kind) continue;

    const title = titleArgument(call);
    if (title === null) continue;

    const callback = callbackArgument(call);
    if (!callback) continue;

    const body = callback.getBody();

    blocks.push({
      title,
      bodyStartLine: body.getStartLineNumber(),
      bodyEndLine: body.getEndLineNumber(),
      isSkipped: kind === 'skip',
      isFixme: kind === 'fixme',
      assertions: findAssertions(body),
    });
  }

  return blocks;
}
