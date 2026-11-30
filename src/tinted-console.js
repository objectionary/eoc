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
module.exports.levels = levels;

module.exports.enable = function enable(level) {
  if (!Object.hasOwn(levels, level)) {
    throw new Error(`Unknown logging level: ${level}`);
  }
  // Enable the specified level and every level above it.
  // Levels below the specified level remain unchanged.
  const levelOrder = Object.keys(levels);
  const startIdx = levelOrder.indexOf(level);
  for (let i = startIdx; i < levelOrder.length; i++) {
    levels[levelOrder[i]] = true;
  }
};
