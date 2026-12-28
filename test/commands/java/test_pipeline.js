/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */
const assert = require('assert');
const path = require('path');
const lint = require('../../../src/commands/lint');
const pipeline = require('../../../src/commands/java/pipeline');

describe('java/pipeline', () => {
  it('builds correct command for eo:register and eo:assemble', async () => {
    const coms = {
      register: {goals: () => ['eo:register']},
      assemble: {goals: () => ['eo:assemble']},
    };
    const calls = [];
    const maven = function maven(command) {
      calls.push(command);
    }
    const opts = {sources: '.', target: 'target-dir'};
    await pipeline(coms, ['register', 'assemble'], opts, maven)
    assert.deepStrictEqual(
      calls[0],
      [
        'eo:register',
        'eo:assemble',
        '-Deo.version=undefined',
        '-Deo.tag=undefined',
        '--quiet',
        `-Deo.sources=${path.resolve(opts.sources)}`,
        `-Deo.target=${path.resolve(opts.target)}`,
        `-Deo.generated=${path.resolve(opts.target, 'generated-sources')}`,
        `-Deo.placed=${path.resolve(opts.target, 'eo-placed.csv')}`,
        '-Deo.placed.format=csv',
        '-Deo.lint.bypass=false',
        '-Dorg.slf4j.simpleLogger.showDateTime=true',
        '-Dorg.slf4j.simpleLogger.dateTimeFormat=yyyy-MM-dd HH:mm:ss',
      ]
    );
  });
  it('resolves dynamic goals and extras for lint', async () => {
    const calls = [];
    const maven = function maven(command) {
      calls.push(command);
    };
    const opts = {
      sources: '.',
      target: 'lint-target-dir',
      parser: '0.63.6-SNAPSHOT',
      easy: true,
    };
    await pipeline({lint}, ['lint'], opts, maven);
    assert(calls[0].includes('eo:lint'));
    assert(calls[0].includes('-Deo.failOnWarning=false'));
    assert(calls[0].includes('-Deo.lint.strict=false'));
  });
  it('passes strict lint flags by default in the pipeline', async () => {
    const calls = [];
    const maven = function maven(command) {
      calls.push(command);
    };
    const opts = {
      sources: '.',
      target: 'lint-target-dir',
      parser: '0.63.6-SNAPSHOT',
    };
    await pipeline({lint}, ['lint'], opts, maven);
    assert(calls[0].includes('eo:lint'));
    assert(calls[0].includes('-Deo.failOnWarning=true'));
    assert(calls[0].includes('-Deo.lint.strict=true'));
  });
  it('uses multiple goals from single command', async () => {
    const coms = {
      resolve: {goals: () => ['eo:resolve', 'eo:place']},
    };
    const calls = [];
    const maven = function maven(command) {
      calls.push(command);
    }
    await pipeline(coms, ['resolve'], {sources: '.', target: 'tgt'}, maven)
    assert(calls[0].includes('eo:resolve'));
    assert(calls[0].includes('eo:place'));
  });
  it('does not leak the maven accumulator into the global scope', () => {
    assert.strictEqual(globalThis.calls, undefined, 'calls leaked onto the global object');
  });
  it('does not leak the pipeline options into the global scope', () => {
    assert.strictEqual(globalThis.opts, undefined, 'opts leaked onto the global object');
  });
  it('starts every run with an isolated accumulator', async () => {
    const coms = {
      register: {goals: () => ['eo:register']},
    };
    const calls = [];
    const maven = function maven(command) {
      calls.push(command);
    }
    await pipeline(coms, ['register'], {sources: '.', target: 'iso-tgt'}, maven)
    assert.strictEqual(calls.length, 1, 'accumulator carried commands from another run');
  });
});
