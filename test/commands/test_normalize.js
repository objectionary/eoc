/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {execSync} = require('child_process');
const {runSync, parserVersion, homeTag, weAreOnline} = require('../helpers');

const eo = '[] > simple\n';

function setup(name, content = eo, stray = []) {
  const home = path.resolve('temp/test-normalize', name);
  const source = path.resolve(home, 'src');
  const target = path.resolve(home, 'target');
  fs.rmSync(home, {recursive: true, force: true});
  fs.mkdirSync(source, {recursive: true});
  for (const xmir of stray) {
    fs.mkdirSync(path.resolve(target, '05-dealpha'), {recursive: true});
    fs.writeFileSync(path.resolve(target, '05-dealpha', xmir), '<object/>');
  }
  fs.writeFileSync(path.resolve(source, 'simple.eo'), content);
  runSync([
    'normalize',
    '--verbose',
    `--parser=${parserVersion}`,
    `--home-tag=${homeTag}`,
    '-s', source,
    '-t', target,
  ]);
  return {home, source, target};
}

describe('normalize', () => {
  before(weAreOnline);
  before(function () {
    try {
      execSync('phino --version', {stdio: 'pipe'});
    } catch (e) {
      console.log('phino is not available, skipping normalize tests');
      this.skip();
    }
  });
  it('normalizes EO files and saves originals in before-normalize/', done => {
    const {source, target} = setup('simple');
    assert(
      fs.existsSync(path.resolve(target, 'before-normalize/simple.eo')),
      'Original .eo file should be saved in before-normalize/'
    );
    assert(
      fs.existsSync(path.resolve(source, 'simple.eo')),
      'Normalized .eo file should exist in sources directory'
    );
    done();
  });
  it('normalized output matches expected content', done => {
    const {source} = setup('content');
    const actual = fs.readFileSync(path.resolve(source, 'simple.eo'), 'utf8');
    const expected = '[] > simple\n';
    assert.strictEqual(
      actual, expected,
      `Normalized output must equal expected.\nExpected:\n${expected}\nActual:\n${actual}`
    );
    done();
  });
  it('normalizes EO files when the project path contains spaces', done => {
    const {source} = setup('with spaces');
    assert.strictEqual(
      fs.readFileSync(path.resolve(source, 'simple.eo'), 'utf8'),
      '[] > simple\n',
      'Normalized output must be produced even when the project path contains spaces'
    );
    done();
  });
  it('normalizes EO files when the project path contains shell metacharacters', done => {
    const {source} = setup('weird (dir) & name');
    assert.strictEqual(
      fs.readFileSync(path.resolve(source, 'simple.eo'), 'utf8'),
      '[] > simple\n',
      'Normalized output must be produced even when the project path contains shell metacharacters'
    );
    done();
  });
  it('normalizes EO files when the project path contains a semicolon', done => {
    const {source} = setup('with; semicolon');
    assert.strictEqual(
      fs.readFileSync(path.resolve(source, 'simple.eo'), 'utf8'),
      '[] > simple\n',
      'Normalized output must be produced even when the project path contains a semicolon'
    );
    done();
  });
  it('backup matches original input and all pipeline files are produced', done => {
    const {source, target} = setup('pipeline');
    const backup = fs.readFileSync(
      path.resolve(target, 'before-normalize/simple.eo'), 'utf8'
    );
    assert.strictEqual(
      backup, eo,
      'Backup in before-normalize/ must exactly match the original input'
    );
    const xmir = path.resolve(target, 'xmir-normalized/simple.xmir');
    assert(fs.existsSync(xmir), 'Normalized XMIR file must exist');
    assert(fs.readFileSync(xmir).length > 0, 'Normalized XMIR file must not be empty');
    const normalized = fs.readFileSync(path.resolve(source, 'simple.eo'), 'utf8');
    assert(normalized.length > 0, 'Normalized .eo file must not be empty');
    done();
  });
  it('normalizes a program with numbers and prints names of arguments', () => {
    const {source} = setup('numbers', [
      '[x n] > simple',
      '  if. > @',
      '    n.eq 0',
      '    1',
      '    x.times',
      '      simple x (n.minus 1)',
      '',
      '  eq. ++> can-cube-two',
      '    simple 2 3',
      '    8',
      '',
    ].join('\n'));
    assert.match(
      fs.readFileSync(path.resolve(source, 'simple.eo'), 'utf8'),
      /2:x\s+3:n/,
      'Positional arguments were not replaced with named ones in the sources'
    );
  });
  it('does not print objects that have no source into the sources', done => {
    const {source} = setup('pulled', eo, ['bytes.xmir']);
    assert.deepStrictEqual(
      fs.readdirSync(source), ['simple.eo'],
      'An XMIR left in 05-dealpha by a previous build must not land in the sources'
    );
    done();
  });
});

describe('normalize with nothing to normalize', () => {
  const home = path.resolve('temp/test-normalize-empty');
  /**
   * Run eoc normalize with Maven replaced by the stub and a stand-in phino
   * on PATH, so the run never leaves the machine.
   * @param {String} target - Target directory with a stale dealpha stage
   * @return {Object} Stdout, stderr and exit status of the run
   */
  const run = (target) => {
    const bin = path.resolve(home, 'fake-bin');
    fs.mkdirSync(bin, {recursive: true});
    if (process.platform === 'win32') {
      fs.copyFileSync(process.execPath, path.join(bin, 'phino.exe'));
    } else {
      const fake = path.join(bin, 'phino');
      fs.writeFileSync(fake, '#!/bin/sh\nexit 0\n');
      fs.chmodSync(fake, 0o755);
    }
    const {spawnSync} = require('child_process');
    return spawnSync(
      'node',
      [
        '-r', path.resolve(__dirname, '../stubs/mvnw.cjs'),
        path.resolve(__dirname, '../../src/eoc.js'), '--batch',
        '--alone', 'normalize',
        '-s', path.resolve(home, 'src'),
        '-t', target,
      ],
      {
        encoding: 'utf-8',
        windowsHide: true,
        timeout: 120000,
        env: {...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`},
      }
    );
  };
  beforeEach(() => {
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'src'), {recursive: true});
    fs.writeFileSync(path.resolve(home, 'src/simple.eo'), eo);
  });
  /**
   * Tests that a dealpha stage without XMIRs matching the sources fails the
   * command instead of reporting success about nothing.
   */
  it('fails with a direction when the stage left nothing to normalize', () => {
    const target = path.resolve(home, 'target');
    fs.mkdirSync(path.resolve(target, '05-dealpha'), {recursive: true});
    fs.writeFileSync(path.resolve(target, '05-dealpha', 'bytes.xmir'), '<object/>');
    const out = run(target);
    assert.notStrictEqual(
      out.status, 0,
      `normalize must not report success when no file was normalized: ${out.stdout}`
    );
    assert.match(
      out.stderr, /no \.xmir files to normalize/i,
      `the error must name the empty input: ${out.stderr}`
    );
    assert.match(
      out.stderr, /dealpha/,
      `the error must recommend the command that fills the input: ${out.stderr}`
    );
  });
});
