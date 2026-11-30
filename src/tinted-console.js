/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const safe = require('colors/safe');
const util = require('node:util'),

  levels = {
    'debug': false,
    'info': true,
    'warn': true,
    'error': true,
  },

  colors = {
    'debug': 'gray',
    'info': 'white',
    'warn': 'yellow',
    'error': 'red',
  };

for (const level in levels) {
  if (levels.hasOwnProperty(level)) {
    const lvl = level,
      before = console[lvl];
    console[level] = function(...args) {
      if (!levels[lvl]) {
        return;
      }
      before.call(
        before,
        safe[colors[lvl]](util.format(...args))
      );
    };
  }
}

/**
 * Enable this particular logging level, and every level above it.
 * Level hierarchy: debug < info < warn < error
 * @param {String} level - The level to enable
 * @throws {Error} If the level is not one of the known ones
 */
module.exports.enable = function enable(level) {
  if (!Object.hasOwn(levels, level)) {
    throw new Error(`Unknown logging level: ${level}`);
  }
  // Set all levels to disabled first, then enable from the specified level upward
  for (const key of Object.keys(levels)) {
    levels[key] = false;
  }
  // Enable the specified level and all levels above it
  const levelOrder = ['debug', 'info', 'warn', 'error'];
  const startIdx = levelOrder.indexOf(level);
  for (let i = startIdx; i < levelOrder.length; i++) {
    levels[levelOrder[i]] = true;
  }
};
