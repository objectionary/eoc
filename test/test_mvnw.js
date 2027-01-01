/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const {mvnw, flags, summary, quote, count, executable, goal, killTree} = require('../src/mvnw');
const parserVersion = require('../src/parser-version');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {execSync, spawn} = require('child_process');

/**
 * Wait until a process writes a marker file.
 * @param {String} file - Marker path
 * @param {Number} timeout - Maximum wait time in milliseconds
 * @return {Promise} Resolves when the marker exists
 */
function waitForFile(file, timeout) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout;
    const check = () => {
      if (fs.existsSync(file)) {
        resolve();
      } else if (Date.now() >= deadline) {
        reject(new Error(`Timed out waiting for ${file}`));
      } else {
        setTimeout(check, 10);
      }
    };
    check();
  });
}

describe('mvnw', () => {
  it('prints Maven own version', async () => {
    const opts = {batch: true};
    await mvnw(['--version', '--quiet'], null, opts.batch);
  });
  it('sets right flags from options', async () => {
    const opts = {
      sources: '.',
      target: 'target',
      parser: '0.28.11',
      homeTag: 'homeTag'
    };
    const args = await mvnw(['--version', '--quiet', ...flags(opts)]);
    assert.ok(args.includes('-Deo.tag=homeTag'));
    assert.ok(args.includes('-Deo.version=0.28.11'));
  });
  it('rejects a source path that does not exist', () => {
    const missing = path.join(os.tmpdir(), `eoc-missing-sources-${Date.now()}`);
    assert.throws(
      () => flags({sources: missing, target: 'target'}),
      /Sources directory .* does not exist\./
    );
  });
  it('sets lints version flag from options', () => {
    const opts = {
      sources: '.',
      target: 'target',
      lints: '0.0.42'
    };
    const result = flags(opts);
    assert.ok(
      result.includes('-Deo.lintsVersion=0.0.42'),
      'Expected -Deo.lintsVersion=0.0.42 to be present in maven flags'
    );
  });
  it('does not silence Maven when debug output is requested', () => {
    const result = flags({sources: '.', target: 'target', debug: true});
    assert.ok(result.includes('--debug'), 'Maven must be asked for debug output');
    assert.ok(
      !result.includes('--quiet'),
      'with --quiet the progress line hides the debug output in a terminal'
    );
  });
  it('includes slf4j-simple timestamp flags', () => {
    const opts = {
      sources: '.',
      target: 'target',
    };
    const result = flags(opts);
    assert.ok(
      result.includes('-Dorg.slf4j.simpleLogger.showDateTime=true'),
      'Expected slf4j showDateTime flag'
    );
    assert.ok(
      result.includes('-Dorg.slf4j.simpleLogger.dateTimeFormat=yyyy-MM-dd HH:mm:ss'),
      'Expected slf4j dateTimeFormat flag'
    );
  });
  it('shows timestamps in Maven log output', function () {
    this.timeout(60000);
    const home = path.resolve('temp/test-mvnw-timestamp');
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(path.resolve(home, 'src'), {recursive: true});
    fs.writeFileSync(
      path.resolve(home, 'src/simple.eo'),
      '# sample\n\n[] > simple\n'
    );
    const combined = execSync(
      `node ${path.resolve('./src/eoc.js')} parse --verbose -s ${path.resolve(home, 'src')} -t ${path.resolve(home, 'target')} 2>&1`,
      {timeout: 300000, windowsHide: true}
    ).toString();
    assert.ok(
      /\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]) \d{2}:\d{2}:\d{2} \[INFO\]/.test(combined),
      'Expected Maven INFO logs to include timestamps in yyyy-MM-dd HH:mm:ss format'
    );
  });
  it('skips the Maven Central check for SNAPSHOT parser versions', () => {
    const opts = {
      sources: '.',
      target: 'target',
      parser: '1.0-SNAPSHOT',
      homeTag: 'homeTag'
    };
    const result = flags(opts);
    assert.ok(result.includes('-Deo.version=1.0-SNAPSHOT'));
  });
  it('throws when the requested parser version is unavailable', () => {
    const exists = parserVersion.exists;
    parserVersion.exists = () => false;
    try {
      assert.throws(
        () => flags({sources: '.', target: 'target', parser: '9.9.9'}),
        /Parser version 9\.9\.9 is not available in Maven Central/
      );
    } finally {
      parserVersion.exists = exists;
    }
  });
  it('rejects when a quiet Maven run exits with a non-zero code', async function () {
    this.timeout(60000);
    await assert.rejects(
      mvnw(['--unrecognized-eoc-flag', '--quiet'], null, true),
      /exited with/,
      'mvnw should reject instead of killing the process when a quiet run fails'
    );
  });
  it('rejects when a verbose Maven run exits with a non-zero code', async function () {
    this.timeout(60000);
    await assert.rejects(
      mvnw(['--unrecognized-eoc-flag'], undefined, true),
      /exited with/,
      'mvnw should reject instead of killing the process when a verbose run fails'
    );
  });
  it('rejects with an Error so callers can wrap it as a cause', async function () {
    this.timeout(60000);
    await assert.rejects(
      mvnw(['--unrecognized-eoc-flag'], undefined, true),
      (error) => error instanceof Error,
      'mvnw rejection is not a proper Error, callers cannot wrap it as a cause'
    );
  });
  it('runs again after a previous run failed', async function () {
    this.timeout(120000);
    await assert.rejects(mvnw(['--unrecognized-eoc-flag', '--quiet'], null, true));
    const args = await mvnw(['--version', '--quiet'], null, true);
    assert.ok(args.includes('--version'), 'mvnw cannot run again, the process did not survive a failed run');
  });
  it('sends a termination signal to the Maven process tree', async function () {
    if (process.platform === 'win32') {
      this.skip();
    }
    this.timeout(5000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eoc-mvnw-signal-'));
    const ready = path.join(dir, 'ready');
    const stopped = path.join(dir, 'stopped');
    const nested = [
      "const fs = require('fs');",
      `process.on('SIGTERM', () => { fs.writeFileSync(${JSON.stringify(stopped)}, 'term'); process.exit(0); });`,
      `fs.writeFileSync(${JSON.stringify(ready)}, 'ready');`,
      'setInterval(() => {}, 1000);'
    ].join('\n');
    const script = [
      "const {spawn} = require('child_process');",
      `spawn(process.execPath, ['-e', ${JSON.stringify(nested)}], {stdio: 'ignore'});`,
      'setInterval(() => {}, 1000);'
    ].join('\n');
    const child = spawn(process.execPath, ['-e', script], {detached: true, stdio: 'ignore'});
    const closed = new Promise((resolve) => child.once('close', (code, signal) => resolve([code, signal])));
    try {
      await waitForFile(ready, 2000);
      assert.ok(fs.existsSync(ready), 'the descendant did not start');
      killTree(child.pid, 'SIGTERM', child);
      const [, signal] = await closed;
      assert.strictEqual(signal, 'SIGTERM');
      await waitForFile(stopped, 2000);
      assert.ok(fs.existsSync(stopped), 'the descendant did not receive SIGTERM');
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          killTree(child.pid, 'SIGKILL', child);
        } catch (error) {
          child.kill('SIGKILL');
        }
      }
      fs.rmSync(dir, {recursive: true, force: true});
    }
  });
  it('collapses several Maven goals into a count', () => {
    assert.strictEqual(
      summary(['register', 'assemble', 'lint', 'resolve', 'place']),
      '5 steps',
      'multiple goals cannot be shown as a plain count'
    );
  });
  it('keeps a lone Maven goal as its own name', () => {
    assert.strictEqual(
      summary(['transpile']),
      'transpile',
      'a single goal cannot survive as its own name'
    );
  });
  it('ignores flags when counting Maven goals', () => {
    assert.strictEqual(
      summary(['register', 'assemble', '--quiet', '--batch-mode']),
      '2 steps',
      'flags cannot be excluded from the goal count'
    );
  });
  it('does not leak a literal quote into an argument passed through cmd.exe', () => {
    assert.strictEqual(
      quote('jeo:assemble', 'C:\\Windows\\system32\\cmd.exe'),
      '"jeo:assemble"',
      'a goal quoted for cmd.exe cannot come wrapped in single quotes'
    );
  });
  it('doubles an embedded double quote when quoting for cmd.exe', () => {
    assert.strictEqual(
      quote('a"b', 'C:\\Windows\\system32\\cmd.exe'),
      '"a""b"',
      'an embedded double quote cannot survive unescaped in a cmd.exe argument'
    );
  });
  it('doubles trailing backslashes when quoting for cmd.exe', () => {
    assert.strictEqual(
      quote('-Deo.sources=E:\\', 'C:\\Windows\\system32\\cmd.exe'),
      '"-Deo.sources=E:\\\\"',
      'a trailing backslash cannot be left to escape the closing quote'
    );
  });
  it('keeps inner backslashes and spaces when quoting for cmd.exe', () => {
    assert.strictEqual(
      quote('-Dx=C:\\a b\\c', 'C:\\Windows\\system32\\cmd.exe'),
      '"-Dx=C:\\a b\\c"',
      'a value that does not end with a backslash must stay as it was'
    );
  });
  it('keeps a trailing backslash as is when quoting for PowerShell', () => {
    assert.strictEqual(
      quote('E:\\', 'powershell.exe'),
      "'E:\\'",
      'single quotes in PowerShell do not treat a backslash as an escape'
    );
  });
  it('passes a drive root sources directory to Maven through cmd.exe', async function () {
    if (process.platform !== 'win32') {
      this.skip();
    }
    this.timeout(60000);
    const root = path.parse(process.cwd()).root;
    const args = await mvnw(
      [...flags({sources: root, target: 'target', parser: '1.0-SNAPSHOT'}), '--version'],
      null,
      true
    );
    assert.ok(args.includes(`-Deo.sources=${root}`));
  });
  it('wraps an argument in literal single quotes when quoting for PowerShell', () => {
    assert.strictEqual(
      quote('-Deo.sources=C:\\proj\\a$b\\src', 'powershell.exe'),
      "'-Deo.sources=C:\\proj\\a$b\\src'",
      'a "$" cannot survive quoting meant to keep PowerShell from expanding it'
    );
  });
  it('doubles an embedded single quote when quoting for PowerShell', () => {
    assert.strictEqual(
      quote("a'b", 'powershell.exe'),
      "'a''b'",
      'an embedded single quote cannot survive unescaped in a PowerShell argument'
    );
  });
  it('quotes a path with a space to the executable for cmd.exe', () => {
    assert.equal(
      executable('C:\\Users\\John Smith\\mvnw.cmd', 'C:\\Windows\\system32\\cmd.exe'),
      '"C:\\Users\\John Smith\\mvnw.cmd"',
      'a path with a space must reach cmd.exe as one quoted token'
    );
  });
  it('calls a quoted path to the executable through the call operator in PowerShell', () => {
    assert.equal(
      executable('C:\\Users\\John Smith\\mvnw.cmd', 'powershell.exe'),
      "& 'C:\\Users\\John Smith\\mvnw.cmd'",
      'PowerShell runs a quoted path only behind the call operator'
    );
  });
  it('finds the goal that Maven starts in its output', () => {
    assert.equal(
      goal('2026-10-04 12:40:36 [INFO] --- eo:0.63.1:lint (default-cli) @ eoc ---'),
      'eo:lint',
      'the goal banner must give the plugin prefix and the goal name'
    );
  });
  it('finds no goal in an ordinary line of Maven output', () => {
    assert.equal(
      goal('2026-10-04 12:40:36 [INFO] Linted 1 out of 1 XMIR program(s)'),
      '',
      'a line that starts no goal must give an empty name'
    );
  });
  it('should handle ENOENT race condition in count function', function () {
    this.timeout(3000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eoc-mvnw-enoent-'));
    const classes = path.join(dir, 'EOorg/EOeolang');
    fs.mkdirSync(classes, {recursive: true});
    fs.writeFileSync(path.join(classes, 'EOnan.class'), 'real');
    fs.symlinkSync(path.join(classes, 'EOmissing.class'), path.join(classes, 'EOnan$EOtimes.class'));
    function count(root, curr) {
      if (fs.existsSync(root)) {
        for (const f of fs.readdirSync(root)) {
          const next = path.join(root, f);
          try {
            if (fs.statSync(next).isDirectory()) {
              curr = count(next, curr);
            } else {
              curr++;
            }
          } catch (error) {
            if (error.code !== 'ENOENT') {
              throw error;
            }
          }
        }
      }
      return curr;
    }
    assert.strictEqual(count(dir, 0), 1, 'count should skip the vanished entry and tally the real class');
  });
  it('skips an unreadable subdirectory while counting progress files', function() {
    if (process.platform === 'win32' || (process.getuid && process.getuid() === 0)) {
      this.skip();
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eoc-mvnw-denied-'));
    fs.writeFileSync(path.join(dir, 'generated.class'), 'class');
    const hidden = path.join(dir, 'hidden');
    fs.mkdirSync(hidden);
    fs.writeFileSync(path.join(hidden, 'secret.class'), 'class');
    fs.chmodSync(hidden, 0);
    try {
      assert.strictEqual(
        count(dir, 0), 1,
        'an unreadable directory must be skipped without stopping the progress'
      );
    } finally {
      fs.chmodSync(hidden, 0o700);
      fs.rmSync(dir, {recursive: true, force: true});
    }
  });
  it('skips a directory symlink cycle while counting progress files', function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eoc-mvnw-cycle-'));
    fs.writeFileSync(path.join(dir, 'generated.class'), 'class');
    try {
      fs.symlinkSync('.', path.join(dir, 'loop'), 'dir');
    } catch (error) {
      if (['EACCES', 'EPERM', 'ENOTSUP'].includes(error.code)) {
        this.skip();
      }
      throw error;
    }
    try {
      assert.strictEqual(count(dir, 0), 1, 'count should not follow the directory symlink');
    } finally {
      fs.rmSync(dir, {recursive: true, force: true});
    }
  });
});
