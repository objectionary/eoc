/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const rel = require('relative');
const path = require('path');
const {mvnw, flags} = require('../mvnw');
const {elapsed} = require('../elapsed');
const {filled} = require('../stages');

/**
 * Command to convert .XMIR files into .EO files.
 * @param {Object} opts - All options
 * @return {Promise} of assemble task
 */
module.exports = function(opts) {
  const input = path.resolve(opts.target, opts.printInput);
  console.debug('Reading from %s', rel(input));
  const output = path.resolve(opts.target, opts.printOutput);
  console.debug('Writing to %s', rel(output));
  return elapsed(async (tracked) => {
    filled(input, '.xmir', 'parse');
    const r = await mvnw(
      ['eo:print']
        .concat(flags(opts))
        .concat(
          [
            `-Deo.print.sources=${input}`,
            `-Deo.print.output=${output}`,
          ]
        ),
      opts.target, opts.batch
    );
    tracked.print(`XMIR files converted to EO files at ${rel(output)}`);
    return r;
  });
};
