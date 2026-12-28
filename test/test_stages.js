/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {filled, located} = require('../src/stages');

describe('stages', () => {
  it('accepts a stage directory with files of the expected type', () => {
    const home = path.resolve('temp/test-stages/filled');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'foo'), {recursive: true});
    fs.writeFileSync(path.resolve(home, 'foo/app.xmir'), '<object/>');
    assert.doesNotThrow(
      () => filled(home, '.xmir', 'parse'),
      'a stage with an XMIR file inside must be accepted'
    );
  });
  it('rejects a stage directory that does not exist', () => {
    assert.throws(
      () => filled(path.resolve('temp/test-stages/absent'), '.xmir', 'parse'),
      /run "eoc parse" first/,
      'a missing stage must be reported with the command that fills it'
    );
  });
  it('rejects a stage directory without files of the expected type', () => {
    const home = path.resolve('temp/test-stages/other');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(home, {recursive: true});
    fs.writeFileSync(path.resolve(home, 'notes.txt'), 'nothing');
    assert.throws(
      () => filled(home, '.java', 'transpile'),
      /no \.java files/,
      'a stage with only foreign files must be reported as empty'
    );
  });
  it('locates a stage directory whatever its number is', () => {
    const home = path.resolve('temp/test-stages/numbered');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, '17-dealpha'), {recursive: true});
    fs.mkdirSync(path.resolve(home, '16-pre-dealpha'), {recursive: true});
    assert.strictEqual(
      located(home, 'dealpha'),
      path.resolve(home, '17-dealpha'),
      'the numbered directory of the stage was not located'
    );
  });
  it('rejects a target without the stage directory', () => {
    assert.throws(
      () => located(path.resolve('temp/test-stages/nowhere'), 'dealpha'),
      /run "eoc dealpha" first/,
      'a target without the stage was not rejected'
    );
  });
  it('ignores a regular file with a matching stage name', () => {
    const home = path.resolve('temp/test-stages/regular-file');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, '17-dealpha'), {recursive: true});
    fs.writeFileSync(path.resolve(home, '16-dealpha'), 'not a directory');
    assert.strictEqual(
      located(home, 'dealpha'),
      path.resolve(home, '17-dealpha'),
      'a regular file must not make the directory ambiguous'
    );
  });
  it('rejects a matching stage name that belongs only to a file', () => {
    const home = path.resolve('temp/test-stages/file-only');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(home, {recursive: true});
    fs.writeFileSync(path.resolve(home, '17-dealpha'), 'not a directory');
    assert.throws(
      () => located(home, 'dealpha'),
      /run "eoc dealpha" first/,
      'a regular file cannot represent a stage directory'
    );
  });
  it('rejects a target where the stage directory is ambiguous', () => {
    const home = path.resolve('temp/test-stages/ambiguous');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, '05-dealpha'), {recursive: true});
    fs.mkdirSync(path.resolve(home, '06-dealpha'), {recursive: true});
    assert.throws(
      () => located(home, 'dealpha'),
      /05-dealpha, 06-dealpha/,
      'a target with two directories of the stage was not rejected'
    );
  });
});
