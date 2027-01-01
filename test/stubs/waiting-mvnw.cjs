/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const path = require('path');
const processes = require('child_process');
const {spawn} = processes;

/**
 * Maven, replaced by a process that prints "started" and waits ten seconds for a signal.
 * @param {String} bin - Path to the executable
 * @param {Array.<String>} params - Its arguments
 * @param {Object} options - Options of the child process
 * @return {Object} Child process
 */
processes.spawn = (bin, params, options) => (
  path.basename(bin) === 'mvnw' ?
    spawn(process.execPath, ['-e', 'console.log("started"); setTimeout(() => {}, 10000);'], options) :
    spawn(bin, params, options)
);
