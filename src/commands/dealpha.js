/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const rel = require('relative');
const path = require('path');
const {mvnw, flags} = require('../mvnw');
const {elapsed} = require('../elapsed');

/**
 * Command to replace positional arguments in .XMIR files with named ones.
 * @param {Object} opts - All options
 * @return {Promise} of dealpha task
 */
module.exports = function(opts) {
  return elapsed(async (tracked) => {
    const r = await mvnw(goals().concat(flags(opts)), opts.target, opts.batch);
    tracked.print(`Positional arguments named in ${rel(path.resolve(opts.target))}`);
    return r;
  });
};

/**
 * Command to get Maven goals for dealpha command.
 * @return {Array.<String>} of Maven goals to run for dealpha command
 */
module.exports.goals = goals;

function goals() {
  return ['eo:infer', 'eo:dealpha'];
}
