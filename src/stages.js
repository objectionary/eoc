/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const fs = require('fs');
const path = require('path');
const rel = require('relative');
const {findFiles} = require('./files');

/**
 * Fail when a pipeline stage has left no files for the next one to read.
 * @param {String} dir - Directory the stage writes to
 * @param {String} ext - Extension of the files it produces, e.g. '.xmir'
 * @param {String} command - The eoc command that fills the directory
 */
module.exports.filled = function(dir, ext, command) {
  if (findFiles(dir, ext).length === 0) {
    throw new Error(
      `There are no ${ext} files in ${rel(dir)}, run "eoc ${command}" first`
    );
  }
};

/**
 * Locate the directory of a pipeline stage, which the EO Maven plugin
 * prefixes with a number that depends on the stages executed before it.
 * @param {String} target - Directory with all generated files
 * @param {String} command - The eoc command that makes the directory
 * @return {String} Absolute path of the directory
 */
module.exports.located = function(target, command) {
  const dirs = fs.existsSync(target) ?
    fs.readdirSync(target).filter((dir) => {
      if (dir.replace(/^\d+-/, '') !== command) {
        return false;
      }
      const stat = fs.statSync(path.join(target, dir), {throwIfNoEntry: false});
      return stat !== undefined && stat.isDirectory();
    }) : [];
  if (dirs.length === 0) {
    throw new Error(
      `There is no "${command}" stage in ${rel(target)}, run "eoc ${command}" first`
    );
  }
  if (dirs.length > 1) {
    throw new Error(
      `There are many "${command}" stages in ${rel(target)}: ${dirs.sort().join(', ')}, use the --clean option`
    );
  }
  return path.resolve(target, dirs[0]);
};
