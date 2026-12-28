/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const lint = require('../../src/commands/lint');
const {runSync, runOutput, assertFilesExist, parserVersion, homeTag, weAreOnline} = require('../helpers');

const simple = [
  '+architect yegor256@gmail.com', '+home https://github.com/objectionary/eoc',
  '+spdx SPDX-License-' +
        'Identifier: MIT', '+unlint mandatory-package',
  '+unlint unit-test-missing', '+version 0.0.0', '', '[x] > simple', ''
].join('\n');

const warning = [
  '# The app.',
  '',
  '+architect me@example.com',
  '+home https://example.com',
  '+package foo',
  '+version 0.0.1',
  '',
  '[] > app',
  '  "hello" > @',
  ''
].join('\n');

describe('lint', () => {
  it('picks a goal for a version semver cannot parse', () => {
    for (const parser of ['0.57', '1.0-rc1', '0.57.3.1', 'latest', '']) {
      assert.deepEqual(
        lint.goals({parser}),
        ['eo:verify'],
        `Expected a goal rather than a TypeError for --parser ${parser}`
      );
    }
  });
  it('picks the linting goal for a modern parser', () => {
    assert.deepEqual(lint.goals({parser: '0.57.3'}), ['eo:lint']);
    assert.deepEqual(lint.goals({parser: '0.45.0'}), ['eo:lint']);
    assert.deepEqual(lint.goals({parser: '0.57-SNAPSHOT'}), ['eo:lint']);
  });
  it('picks the verifying goal for an older parser', () => {
    assert.deepEqual(lint.goals({parser: '0.44.0'}), ['eo:verify']);
  });
  it('extras returns both failOnWarning and lint.strict flags', (done) => {
    assert.deepEqual(
      lint.extras({easy: false}),
      ['-Deo.failOnWarning=true', '-Deo.lint.strict=true']
    );
    assert.deepEqual(
      lint.extras({easy: true}),
      ['-Deo.failOnWarning=false', '-Deo.lint.strict=false']
    );
    assert.deepEqual(
      lint.extras({}),
      ['-Deo.failOnWarning=true', '-Deo.lint.strict=true']
    );
    done();
  });
  before(weAreOnline);
  it('lints a simple .EO program', (done) => {
    const home = path.resolve('temp/test-lint/simple');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'src'), {recursive: true});
    fs.writeFileSync(path.resolve(home, 'src/simple.eo'), simple);
    const stdout = runSync([
      'lint',
      '--verbose',
      '--easy',
      '--track-transformation-steps',
      `--parser=${parserVersion}`,
      `--home-tag=${homeTag}`,
      '-s', path.resolve(home, 'src'),
      '-t', path.resolve(home, 'target'),
    ]);
    const linted = fs.readdirSync(path.resolve(home, 'target')).find(
      (dir) => /^\d+-lint$/.test(dir)
    );
    assert.ok(linted, 'the numbered -lint directory must exist in the target');
    assertFilesExist(
      stdout, home,
      [
        'target/01-parse/simple.xmir',
        `target/${linted}/simple.xmir`,
      ]
    );
    assert(!fs.existsSync(path.resolve('../../mvnw/target')));
    done();
  });
  it('ignores warnings when --easy is provided', (done) => {
    const home = path.resolve('temp/test-lint/warnings');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'src/foo'), {recursive: true});
    fs.writeFileSync(path.resolve(home, 'src/foo/app.eo'), warning);
    const strict = runOutput([
      'lint',
      `--parser=${parserVersion}`,
      `--home-tag=${homeTag}`,
      '-s', path.resolve(home, 'src'),
      '-t', path.resolve(home, 'target-strict'),
    ]);
    assert.notEqual(
      strict.status,
      0,
      'lint without --easy must fail on a program with warnings'
    );
    const stdout = runSync([
      'lint',
      '--verbose',
      '--easy',
      '--track-transformation-steps',
      `--parser=${parserVersion}`,
      `--home-tag=${homeTag}`,
      '-s', path.resolve(home, 'src'),
      '-t', path.resolve(home, 'target-easy'),
    ]);
    const linted = fs.readdirSync(path.resolve(home, 'target-easy')).find(
      (dir) => /^\d+-lint$/.test(dir)
    );
    assert.ok(linted, 'the numbered -lint directory must exist in the target');
    assertFilesExist(
      stdout, home,
      [
        'target-easy/01-parse/foo/app.xmir',
        `target-easy/${linted}/foo/app.xmir`,
      ]
    );
    done();
  });
  it('avoid linting if --blind option is provided', (done) => {
    const home = path.resolve('temp/test-lint/simple');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'src'), {recursive: true});
    fs.writeFileSync(path.resolve(home, 'src/simple.eo'), simple);
    runSync([
      'lint',
      '--verbose',
      '--blind',
      '--track-transformation-steps',
      `--parser=${parserVersion}`,
      `--home-tag=${homeTag}`,
      '-s', path.resolve(home, 'src'),
      '-t', path.resolve(home, 'target'),
    ]);
    assert(
      !fs.readdirSync(path.resolve(home, 'target')).some(
        (dir) => /^\d+-lint$/.test(dir)
      ),
      'Linting should be skipped with --blind option');
    done();
  });
  it('fails when --lints asks for a version of lints that does not exist', (done) => {
    const home = path.resolve('temp/test-lint/lints');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'src'), {recursive: true});
    fs.writeFileSync(path.resolve(home, 'src/simple.eo'), simple);
    const result = runOutput([
      'lint',
      '--verbose',
      '--easy',
      '--lints=99.99.99',
      `--parser=${parserVersion}`,
      `--home-tag=${homeTag}`,
      '-s', path.resolve(home, 'src'),
      '-t', path.resolve(home, 'target'),
    ]);
    assert.notEqual(result.status, 0, 'a missing lints version must not pass');
    assert(
      result.stdout.includes('lints:jar:99.99.99'),
      'Maven must try to resolve the lints version given with --lints'
    );
    done();
  });
});
