/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');
const {mvnw, flags} = require('../mvnw');
const {elapsed} = require('../elapsed');
const {findFiles, saveFile, copyDir} = require('../files');
const {located} = require('../stages');
const relative = require('relative');
const PHINO_TIMEOUT_MS = 3000;

/**
 * Checks whether phino is installed and responds to its version request.
 * @param {Function} execute - Process executor
 */
function verifyPhino(execute = execFileSync) {
  try {
    execute(
      'phino',
      ['--version'],
      {stdio: 'pipe', timeout: PHINO_TIMEOUT_MS, killSignal: 'SIGKILL'}
    );
  } catch (error) {
    if (error.code === 'ETIMEDOUT') {
      throw new Error(
        `phino --version check timed out after ${PHINO_TIMEOUT_MS / 1000} seconds`,
        {cause: error}
      );
    }
    throw new Error('phino is not installed, see https://github.com/objectionary/phino', {cause: error});
  }
}

/**
 * Command to normalize .EO files via phi-calculus using phino.
 * Takes XMIR with named arguments, converts XMIR → .phi → normalize → .phi → XMIR → .eo.
 * Original .eo files are saved to .eoc/before-normalize/ for debugging.
 * Fails if phino is not installed.
 * @param {Object} opts - All options
 * @return {Promise} of normalize task
 */
module.exports = function(opts) {
  if (opts.sources === undefined) {
    throw new Error('Sources directory is not specified. Please provide it with --sources option.');
  }
  if (opts.target === undefined) {
    throw new Error('Target directory is not specified. Please provide it with --target option.');
  }
  verifyPhino();
  const sources = path.resolve(opts.sources);
  const target = path.resolve(opts.target);
  return elapsed(async (tracked) => {
    copyDir(
      sources, path.join(target, 'before-normalize'), '.eo', target, new Set(), target
    );
    const named = located(target, 'dealpha');
    const normed = path.join(target, 'xmir-normalized');
    fs.rmSync(normed, {recursive: true, force: true});
    const xmirs = findFiles(named, '.xmir').filter(
      (xmir) => fs.existsSync(
        path.join(sources, path.relative(named, xmir).replace(/\.xmir$/, '.eo'))
      )
    );
    if (xmirs.length === 0) {
      throw new Error(
        `There are no .xmir files to normalize in ${relative(named)}, run "eoc dealpha" first`
      );
    }
    console.debug('Found %d XMIR file(s) to normalize', xmirs.length);
    for (const xmir of xmirs) {
      const rel = path.relative(named, xmir);
      console.debug('Normalizing %s', rel);
      const ts = Date.now();
      let out;
      try {
        out = execFileSync(
          'phino',
          ['rewrite', '--input=xmir', '--output=xmir', '--normalize', xmir],
          {stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024}
        );
      } catch (error) {
        throw new Error(`Failed to normalize ${relative(xmir)}: ${error.message}`, {cause: error});
      }
      console.debug('Normalized in %dms', Date.now() - ts);
      saveFile(normed, rel, out, target);
    }
    const r = await mvnw(
      ['eo:print']
        .concat(flags(opts))
        .concat([
          `-Deo.print.sources=${normed}`,
          `-Deo.print.output=${sources}`,
        ]),
      opts.target, opts.batch
    );
    tracked.print(`EO files normalized in ${relative(sources)}`);
    return r;
  });
};

module.exports.verifyPhino = verifyPhino;
