#!/usr/bin/env node

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {parse} from "@babel/parser";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const appPath = resolve(root, "app/webgl-generator/src/runtime/app.js");
const workerPath = resolve(root, "app/webgl-generator/src/runtime/height-derived-worker-task.js");
const regenerationWorkerPath = resolve(root, "app/webgl-generator/src/runtime/regeneration-worker-task.js");

const appSource = readFileSync(appPath, "utf8");
const workerSource = readFileSync(workerPath, "utf8");
const regenerationWorkerSource = readFileSync(regenerationWorkerPath, "utf8");
const bundleSource = readFileSync(resolve(root, "app/webgl-generator/src/runtime/regeneration-constraint-bundle.js"), "utf8");

const evidence = validateSources(appSource, workerSource, regenerationWorkerSource);

const appWithUnboundCapture = replaceExactlyOnce(
  appSource,
  '  const constraintBundle = captureRegenerationConstraintBundle(state.map, {closure: ["world"]});',
  '  captureRegenerationConstraintBundle(state.map, {closure: ["world"]});'
);
assert.throws(
  () => validateSources(appWithUnboundCapture, workerSource, regenerationWorkerSource),
  /main bundle capture/,
  "standalone capture call must not replace the bound main bundle declaration"
);

const appWithoutCoreBundle = replaceExactlyOnce(
  appSource,
  "        ...options,\n        constraintBundle\n      });",
  "        ...options\n      });"
);
assert.throws(
  () => validateSources(appWithoutCoreBundle, workerSource, regenerationWorkerSource),
  /state transaction core call/,
  "states core call must receive the captured constraintBundle"
);

const workerWithoutRealLockedStates = replaceExactlyOnce(
  regenerationWorkerSource,
  "  const capturedStateLocks = constraintBundle ? {snapshots: constraintBundle.lockedStates} : captureLockedRegenerationObjects(map, OBJECT_KIND.STATE);",
  '  const capturedStateLocks = constraintBundle ? {snapshots: []} : captureLockedRegenerationObjects(map, OBJECT_KIND.STATE);\n  "constraintBundle.lockedStates";'
);
assert.throws(
  () => validateSources(appSource, workerSource, workerWithoutRealLockedStates),
  /worker state lockedStates/,
  "standalone string must not replace the real lockedStates read"
);

const workerWithSkip = replaceExactlyOnce(workerSource,
  "    const result = lockSession.regenerate(kind);",
  "    if (constraintBundle.isDomainFullyLocked(domain)) continue;\n    const result = lockSession.regenerate(kind);"
);
assert.throws(() => validateSources(appSource, workerWithSkip, regenerationWorkerSource), /height must not skip fully locked domains/);

const workerWithPreservedInput = replaceExactlyOnce(regenerationWorkerSource,
  "kind, {...scope, constraintBundle: session.generation}, bundle, militaryBefore",
  "kind, {...scope, constraintBundle: bundle}, bundle, militaryBefore"
);
assert.throws(() => validateSources(appSource, workerSource, workerWithPreservedInput), /regeneration batch/);

const sessionWithoutRestore = replaceExactlyOnce(bundleSource,
  "preserved.restore(map, {domains, rebuiltRoutes:", "preserved.assertDomain(map, {domains, rebuiltRoutes:"
);
assert.throws(() => validateSources(appSource, workerSource, regenerationWorkerSource, sessionWithoutRestore), /merge session/);

console.log("webgl generator regeneration lock height/state regression passed", {
  ...evidence,
  negativeCases: 6,
  browserRuns: 0
});

function validateSources(currentAppSource, currentWorkerSource, currentRegenerationWorkerSource, currentBundleSource = bundleSource) {
  const bundleAst = parseModule(currentBundleSource);
  const appAst = parseModule(currentAppSource);
  const workerAst = parseModule(currentWorkerSource);
  const regenerationWorkerAst = parseModule(currentRegenerationWorkerSource);

  const heightEntry = functionTokens(currentAppSource, appAst, "rebuildHeightDerivedViaAction");
  const mainCapture = [
    "const", "constraintBundle", "=", "captureRegenerationConstraintBundle", "(", "state", ".", "map", ",", "{",
    "closure", ":", "[", '"world"', "]", "}", ")", ";"
  ];
  assertSequenceCount(heightEntry, mainCapture, 1, "main bundle capture");
  assertSequenceCount(
    heightEntry,
    ["executeWorkerMapMutation", "(", "state", ",", "documentRef", ",", "{"],
    1,
    "main worker mutation"
  );
  assertSequenceCount(
    heightEntry,
    [
      "assertCommitted", ":", "(", ")", "=>", "constraintBundle", ".", "assertDomain", "(",
      "state", ".", "map", ",", '"world"', ",", '"after"', ")"
    ],
    1,
    "main committed world assertion"
  );
  assertBefore(
    heightEntry,
    mainCapture,
    ["executeWorkerMapMutation", "(", "state", ",", "documentRef", ",", "{"],
    "main capture must precede worker dispatch"
  );

  const heightWorker = functionTokens(currentWorkerSource, workerAst, "runHeightDerivedWorkerTask");
  const batch = functionTokens(currentRegenerationWorkerSource, regenerationWorkerAst, "createRegenerationWorkerBatch");
  const session = functionTokens(currentBundleSource, bundleAst, "createRegenerationPostMergeSession");
  // 第 365 项后，全部显式锁也要参与重建。只在整批结束时接回原件。
  assertSequenceCount(heightWorker, ["isDomainFullyLocked"], 0, "height must not skip fully locked domains");
  assertSequenceCount(batch, ["isDomainFullyLocked"], 0, "batch must not skip fully locked domains");
  assertOrderedCalls(heightWorker, [
    'const lockSession = createRegenerationWorkerBatch(map, kinds);',
    'const constraintBundle = lockSession.generation;',
    'const domain = DOMAIN_BY_KIND[kind] || kind;',
    'constraintBundle.assertDomain(map, domain, "before");',
    'const result = lockSession.regenerate(kind);',
    'constraintBundle.assertDomain(map, domain, "after");',
    'constraintBundle.assertDomain(map, "world", "after");',
    'lockSession.commit("height-derived-after");',
    'const aggregate = buildAggregate(scope, steps);'
  ], "height worker");
  assertSequenceCount(heightWorker, ["finally", "{", "lockSession", ".", "close", "(", ")", ";", "}"], 1, "height releases locks on failure");
  const capture = 'const bundle = captureRegenerationConstraintBundle(map, {closure: ["world"]});';
  assertOrderedCalls(batch, [
    capture,
    'const session = createRegenerationPostMergeSession(map, {closure: ["world"]}, bundle);',
    'const result = regenerateMapAttribute(map, kind, {...scope, constraintBundle: session.generation}, bundle, militaryBefore);',
    'session.commit(phase, domains);',
    'for (const finalize of pending) finalize();',
    'bundle.assertDomain(map, "world", phase);'
  ], "regeneration batch");
  assertSequenceCount(batch, ["generation", ":", "session", ".", "generation", ",", "close", ":", "session", ".", "close"], 1, "batch exposes generation and cleanup");
  assertOrderedCalls(session, [
    'const restoreLockStore = hideRegenerationLocks(map);',
    'preserved.hide(map);',
    'const generation = captureRegenerationConstraintBundle(map, options);',
    'preserved.restore(map, {domains, rebuiltRoutes: Boolean(map.settlements?.routes && map.settlements.routes !== routesBefore)});',
    'preserved.assertDomain(map, "world", phase);',
    'restoreLockStore();'
  ], "merge session");
  assertDomainMapping(workerAst);

  const stateTransaction = functionTokens(currentAppSource, appAst, "regenerateMapAttributeViaApi");
  const transactionCapture = [
    "const", "constraintBundle", "=", "options", ".", "constraintBundle", "||",
    "captureRegenerationConstraintBundle", "(", "state", ".", "map", ",", "{",
    "closure", ":", "[", '"world"', "]", "}", ")", ";"
  ];
  const transactionCore = [
    "regenerateMapAttributeCoreViaApi", "(", "state", ",", "documentRef", ",", "targetKind", ",", "{",
    "...", "options", ",", "constraintBundle", "}", ")"
  ];
  assertSequenceCount(stateTransaction, transactionCapture, 1, "state transaction bundle capture");
  assertSequenceCount(stateTransaction, transactionCore, 1, "state transaction core call");
  assertSequenceCount(
    stateTransaction,
    ["constraintBundle", ".", "assertDomain", "(", "state", ".", "map", ",", '"world"', ",", '"after"', ")"],
    1,
    "state transaction world assertion"
  );
  assertBefore(stateTransaction, transactionCapture, transactionCore, "state capture must precede core mutation");

  const mainState = functionTokens(currentAppSource, appAst, "regenerateStates");
  const workerState = functionTokens(currentRegenerationWorkerSource, regenerationWorkerAst, "regenerateStates");
  for (const [label, tokens] of [["main", mainState], ["worker", workerState]]) {
    for (const field of ["lockedStates", "lockedProvinces", "lockedCities", "lockedRoutes"]) {
      assertSequenceCount(tokens, ["constraintBundle", ".", field], 1, `${label} state ${field}`);
    }
  }
  assertSequenceCount(
    mainState,
    ["restoreRegenerationSalt", "(", "map", ",", "previousSalt", ")", ";", "throw", "error", ";"],
    1,
    "main state rollback"
  );
  assertSequenceCount(
    workerState,
    ["restoreRegenerationSalt", "(", "map", ",", "previousSalt", ")", ";", "return", "regenerationResult", "("],
    1,
    "worker state no-result rollback"
  );

  return {
    height: {
      mainBundleCaptures: countSequence(heightEntry, mainCapture),
      workerBundleCaptures: countSequence(batch, statementTokens(capture)),
      domains: 8,
      finalClosure: "world"
    },
    state: {
      bundleCaptures: countSequence(stateTransaction, transactionCapture),
      protectedSlices: 4,
      diplomacyLockPriority: "preserve-and-regenerate",
      rollback: "salt"
    }
  };
}

function assertDomainMapping(ast) {
  const declaration = findNode(ast, node => node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.id.name === "DOMAIN_BY_KIND");
  assert.ok(declaration, "DOMAIN_BY_KIND declaration must exist");
  assert.equal(declaration.init?.type, "CallExpression", "DOMAIN_BY_KIND must be created by a call");
  assert.equal(declaration.init?.callee?.type, "MemberExpression", "DOMAIN_BY_KIND must call Object.freeze");
  assert.equal(declaration.init.callee.object?.name, "Object", "DOMAIN_BY_KIND owner must be Object");
  assert.equal(declaration.init.callee.property?.name, "freeze", "DOMAIN_BY_KIND must be frozen");
  const object = declaration.init.arguments?.[0];
  assert.equal(object?.type, "ObjectExpression", "DOMAIN_BY_KIND must freeze an object literal");
  const entries = object.properties.map(property => {
    assert.equal(property.type, "ObjectProperty", "DOMAIN_BY_KIND may only contain direct object properties");
    assert.equal(property.computed, false, "DOMAIN_BY_KIND keys must be static");
    assert.equal(property.value?.type, "StringLiteral", "DOMAIN_BY_KIND values must be string literals");
    const key = property.key.type === "Identifier" ? property.key.name : property.key.value;
    return [key, property.value.value];
  });
  assert.deepEqual(Object.fromEntries(entries), {
    features: "features",
    rivers: "rivers",
    states: "states-provinces",
    religions: "religions",
    markers: "markers-economy",
    diplomacy: "diplomacy",
    military: "military",
    zones: "zones"
  }, "DOMAIN_BY_KIND must retain the exact eight-domain closure mapping");
}

function parseModule(source) {
  return parse(source, {sourceType: "module", tokens: true});
}

function functionTokens(source, ast, name) {
  const node = findNode(ast, candidate => candidate.type === "FunctionDeclaration" && candidate.id?.name === name);
  assert.ok(node, `function ${name} must exist`);
  return ast.tokens
    .filter(token => token.start >= node.start && token.end <= node.end && typeof token.type?.label === "string" && token.type.label !== "eof")
    .map(token => source.slice(token.start, token.end));
}

function findNode(rootNode, predicate) {
  const queue = [rootNode];
  const visited = new Set();
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== "object" || visited.has(node)) continue;
    visited.add(node);
    if (predicate(node)) return node;
    for (const [key, value] of Object.entries(node)) {
      if (["tokens", "comments", "loc", "extra"].includes(key)) continue;
      if (Array.isArray(value)) queue.push(...value);
      else if (value && typeof value === "object") queue.push(value);
    }
  }
  return null;
}

function statementTokens(source) {
  return parseModule(source).tokens.filter(token => token.type.label !== "eof").map(token => source.slice(token.start, token.end));
}

function assertOrderedCalls(tokens, statements, label) {
  let previous;
  for (const statement of statements) {
    const expected = statementTokens(statement);
    assertSequenceCount(tokens, expected, 1, label);
    if (previous) assertBefore(tokens, previous, expected, `${label} order before ${statement}`);
    previous = expected;
  }
}

function assertSequenceCount(tokens, expected, count, label) {
  assert.equal(
    countSequence(tokens, expected),
    count,
    `${label}: expected exact executable token sequence ${JSON.stringify(expected)} ${count} time(s)`
  );
}

function assertBefore(tokens, first, second, label) {
  const firstIndex = indexOfSequence(tokens, first);
  const secondIndex = indexOfSequence(tokens, second);
  assert.ok(firstIndex >= 0 && secondIndex >= 0 && firstIndex < secondIndex, label);
}

function countSequence(tokens, expected) {
  let count = 0;
  for (let index = 0; index <= tokens.length - expected.length; index++) {
    if (expected.every((token, offset) => tokens[index + offset] === token)) count++;
  }
  return count;
}

function indexOfSequence(tokens, expected) {
  for (let index = 0; index <= tokens.length - expected.length; index++) {
    if (expected.every((token, offset) => tokens[index + offset] === token)) return index;
  }
  return -1;
}

function replaceExactlyOnce(source, target, replacement) {
  assert.equal(source.split(target).length - 1, 1, `negative fixture target must occur exactly once: ${target}`);
  return source.replace(target, replacement);
}
