/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */
const assert = require('assert');
const test = require('../../../src/commands/java/test');

describe('java/test', () => {
  it('builds -Dtest filter from --object with package', async () => {
    let captured;
    await test(
      {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: 'foo.app.works-fine'},
      (args) => { captured = args; }
    );
    assert.ok(
      captured.includes('-Dtest=org.eolang.foo.TestEOapp*#works_fine'),
      `expected -Dtest=org.eolang.foo.TestEOapp*#works_fine, got: ${captured}`
    );
  });
  it('compiles test sources before running them', async () => {
    let captured;
    await test(
      {stack: '64M', heap: '256M', sources: 'src', target: 'target'},
      (args) => { captured = args; }
    );
    assert.deepStrictEqual(captured.slice(0, 2), ['test-compile', 'surefire:test']);
  });
  it('builds -Dtest filter from --object without package', async () => {
    let captured;
    await test(
      {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: 'app.works-fine'},
      (args) => { captured = args; }
    );
    assert.ok(
      captured.includes('-Dtest=org.eolang.TestEOapp*#works_fine'),
      `expected -Dtest=org.eolang.TestEOapp*#works_fine, got: ${captured}`
    );
  });
  it('rejects an explicitly empty --object instead of running every test', () => {
    assert.throws(
      () => test(
        {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: ''},
        (args) => args
      ),
      /Invalid --object format/,
      'an empty --object should be rejected'
    );
  });
  it('cannot accept an object with a single segment', () => {
    assert.throws(
      () => test(
        {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: 'app'},
        (args) => args
      ),
      /Invalid --object format/,
      'single-segment object should be rejected but was not'
    );
  });
  it('cannot accept an object with a trailing empty segment', () => {
    assert.throws(
      () => test(
        {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: 'app.'},
        (args) => args
      ),
      /Invalid --object format/,
      'trailing empty segment should be rejected but was not'
    );
  });
  it('cannot accept an object with a leading empty segment', () => {
    assert.throws(
      () => test(
        {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: '.works-fine'},
        (args) => args
      ),
      /Invalid --object format/,
      'leading empty segment should be rejected but was not'
    );
  });
  it('cannot accept an object made only of dots', () => {
    assert.throws(
      () => test(
        {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: '..'},
        (args) => args
      ),
      /Invalid --object format/,
      'dots-only object should be rejected but was not'
    );
  });
  it('builds -Dtest filter from --object with a deep package', async () => {
    let captured;
    await test(
      {stack: '64M', heap: '256M', sources: 'src', target: 'target', object: 'foo.bar.app.works-fine'},
      (args) => { captured = args; }
    );
    assert.ok(
      captured.includes('-Dtest=org.eolang.foo.bar.TestEOapp*#works_fine'),
      `expected -Dtest=org.eolang.foo.bar.TestEOapp*#works_fine, got: ${captured}`
    );
  });
  it('omits -Dtest when --object is not provided', async () => {
    let captured;
    await test(
      {stack: '64M', heap: '256M', sources: 'src', target: 'target'},
      (args) => { captured = args; }
    );
    assert.ok(
      !captured.some((a) => a.startsWith('-Dtest=')),
      `expected no -Dtest arg, got: ${captured}`
    );
  });
  it('passes execution options to Maven', async () => {
    let captured;
    await test(
      {
        stack: '64M',
        heap: '256M',
        sources: 'src',
        target: 'target',
        batch: true,
      },
      (args, target, batch) => {
        captured = {args, target, batch};
      }
    );
    assert.strictEqual(captured.target, 'target');
    assert.strictEqual(captured.batch, true);
  });
});
