/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const rel = require('relative');
const path = require('path');
const {mvnw, flags} = require('../mvnw');
const {elapsed} = require('../elapsed');
const semver = require('semver');
const {filled} = require('../stages');

/**
 * Command to lint .XMIR files.
 * @param {Hash} opts - All options
 * @return {Promise} of assemble task
 */
module.exports = function(opts) {
  const linting = goals(opts)[0] === 'eo:lint';
  return elapsed(async (tracked) => {
    filled(path.resolve(opts.target, '01-parse'), '.xmir', 'parse');
    try {
      const r = await mvnw(
        goals(opts).concat(flags(opts)).concat(extras(opts)),
        opts.target, opts.batch
      );
      tracked.print(
        `EO program ${linting ? 'linted' : 'verified'} in ${rel(path.resolve(opts.target))}`
      );
      return r;
    } catch (error) {
      const hint = opts.easy ? '' : '; you may disable warnings via the --easy option';
      throw new Error(`${error.message}${hint}`, {cause: error});
    }
  });
};

/**
 * Command to get Maven goals for lint command.
 * @return {Array.<String>} of Maven goals to run for lint command
 */
module.exports.goals = goals;

/**
 * Command to get extra Maven flags for lint command.
 * @return {Array.<String>} of extra Maven flags to run for lint command
 */
module.exports.extras = extras;

function goals(opts) {
  if (opts.parser.endsWith('-SNAPSHOT') || (semver.valid(opts.parser) !== null && semver.gte(opts.parser, '0.45.0'))) {
    return ['eo:lint'];
  }
  return ['eo:verify'];
}

function extras(opts) {
  const strict = opts.easy ? 'false' : 'true';
  return [
    `-Deo.failOnWarning=${strict}`,
    `-Deo.lint.strict=${strict}`,
  ];
}
