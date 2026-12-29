/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {flags} = require('../src/eo2jsw');

describe('eo2jsw', () => {
  it('puts the name of every flag in its own argv entry', () => {
    for (const entry of flags({target: 'target'}, 'lib')) {
      assert.ok(
        !entry.includes(' ') || !entry.startsWith('--'),
        `The entry "${entry}" holds a flag and its value together, which execFileSync does not split`
      );
    }
  });
  it('names the foreign catalog as a flag and a value', () => {
    const args = flags({target: 'target'}, 'lib');
    const at = args.indexOf('--foreign');
    assert.notStrictEqual(at, -1, 'the --foreign flag must be an entry of its own');
    assert.strictEqual(args[at + 1], 'eo-foreign.json');
  });
  it('finds eo2js installed next to eolang', async () => {
    const modules = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eoc-eo2jsw-')), 'node_modules');
    try {
      const wrapper = path.join(modules, 'eolang/src/eo2jsw.js');
      const lib = path.join(modules, 'eo2js/src');
      const ran = path.join(modules, 'ran.txt');
      fs.mkdirSync(path.dirname(wrapper), {recursive: true});
      fs.mkdirSync(lib, {recursive: true});
      fs.copyFileSync(path.resolve(__dirname, '../src/eo2jsw.js'), wrapper);
      fs.writeFileSync(
        path.join(lib, 'eo2js.js'),
        `require('fs').writeFileSync(${JSON.stringify(ran)}, process.argv[2]);`
      );
      await require(wrapper)('transpile', {target: 'target'});
      assert.strictEqual(fs.readFileSync(ran, 'utf8'), 'transpile');
    } finally {
      fs.rmSync(path.dirname(modules), {recursive: true, force: true});
    }
  });
});
