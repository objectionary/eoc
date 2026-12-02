/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');

describe('tinted-console', () => {
  const mod = require('../src/tinted-console');
  beforeEach(() => {
    mod.levels.debug = false;
    mod.levels.info = true;
    mod.levels.warn = true;
    mod.levels.error = true;
  });
  it('allows console.warn without errors', () => {
    assert.doesNotThrow(() => console.warn('ok'));
  });
  it('leaves console.trace printing its stack', () => {
    const written = [];
    const original = process.stderr.write;
    process.stderr.write = (chunk) => {
      written.push(String(chunk));
      return true;
    };
    try {
      console.trace('looking for the caller');
    } finally {
      process.stderr.write = original;
    }
    const out = written.join('');
    assert.ok(
      out.includes('looking for the caller'),
      `console.trace printed nothing: ${out}`
    );
    assert.ok(
      out.includes('    at '),
      `console.trace printed no stack: ${out}`
    );
  });
  it('refuses a level it does not know', () => {
    assert.throws(
      () => mod.enable('nope'),
      /Unknown logging level: nope/,
      'an unknown level must be reported, not quietly ignored'
    );
  });
  it('enables the level it is given', () => {
    assert.doesNotThrow(() => mod.enable('debug'));
    const written = [];
    const original = process.stdout.write;
    process.stdout.write = (chunk) => {
      written.push(String(chunk));
      return true;
    };
    try {
      console.debug('hello from the test');
    } finally {
      process.stdout.write = original;
    }
    assert.ok(
      written.join('').includes('hello from the test'),
      'an enabled level must print'
    );
  });
  it('enable("warn") enables warn and error but leaves debug unchanged', () => {
    mod.enable('warn');
    assert.strictEqual(mod.levels.debug, false);
    assert.strictEqual(mod.levels.info, true);
    assert.strictEqual(mod.levels.warn, true);
    assert.strictEqual(mod.levels.error, true);
  });
  it('enable("error") enables only error and leaves others unchanged', () => {
    mod.enable('error');
    assert.strictEqual(mod.levels.debug, false);
    assert.strictEqual(mod.levels.info, true);
    assert.strictEqual(mod.levels.warn, true);
    assert.strictEqual(mod.levels.error, true);
  });
  it('levels object is exported for inspection', () => {
    assert.ok(mod.levels, 'levels must be exported');
    assert.ok(mod.levels.debug !== undefined, 'levels.debug must exist');
    assert.ok(mod.levels.info !== undefined, 'levels.info must exist');
    assert.ok(mod.levels.warn !== undefined, 'levels.warn must exist');
    assert.ok(mod.levels.error !== undefined, 'levels.error must exist');
  });
});
