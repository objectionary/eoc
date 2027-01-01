/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');
const {runSync} = require('../helpers');
const audit = require('../../src/commands/audit');

describe('audit', () => {
  it('prints the version of every package', (done) => {
    const stdout = runSync(['audit']);
    ['eoc:', 'eo-maven-plugin:', 'objectionary/home:', 'jeo-maven-plugin:'].forEach((name) => {
      assert(stdout.includes(name), stdout);
    });
    assert(stdout.includes('Apache Maven'), stdout);
    done();
  });
  it('resolves the version of every package', (done) => {
    audit.packages({parser: '0.62.1', homeTag: '0.62.1'}).forEach(([name, ver]) => {
      assert(ver !== undefined && ver !== '', `${name} is not resolved`);
    });
    done();
  });
  it('reports an explicitly configured lints version', () => {
    const packages = audit.packages({parser: '0.63.6', homeTag: '0.63.6', lints: '0.6.2'});
    assert.deepStrictEqual(packages.find(([name]) => name === 'lints'), ['lints', '0.6.2']);
  });
  it('does not invent a lints version without an override', () => {
    const packages = audit.packages({parser: '0.63.6', homeTag: '0.63.6'});
    assert(!packages.some(([name]) => name === 'lints'));
  });
});
