/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const fs = require('fs');
const path = require('path');
const {runSync, assertFilesExist, parserVersion, homeTag, weAreOnline} = require('../helpers');
const {located} = require('../../src/stages');

describe('dealpha', () => {
  before(weAreOnline);
  it('saves XMIR files with named arguments', () => {
    const home = path.resolve('temp/test-dealpha/simple');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'src'), {recursive: true});
    fs.writeFileSync(path.resolve(home, 'src/cactus.eo'), '[] > cactus\n');
    const stdout = runSync([
      'dealpha',
      '--verbose',
      `--parser=${parserVersion}`,
      `--home-tag=${homeTag}`,
      '-s', path.resolve(home, 'src'),
      '-t', path.resolve(home, 'target'),
    ]);
    assertFilesExist(stdout, located(path.resolve(home, 'target'), 'dealpha'), ['cactus.xmir']);
  });
});
