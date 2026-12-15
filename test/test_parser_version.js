/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');
let parserVersion = require('../src/parser-version');
const {weAreOnline} = require('./helpers');

describe('parser-version', () => {
  before(weAreOnline);
  describe('get()', () => {
    it('fetches the latest version from Maven Central', () => {
      const version = parserVersion.get();
      assert(version);
      assert(typeof version === 'string');
      assert(/^\d+\.\d+\.\d+$/.test(version), `Version ${version} should match semver pattern`);
    });
    it('complains about a 200 that is not the metadata', () => {
      const cached = parserVersion.value;
      parserVersion.value = '';
      try {
        assert.throws(
          () => parserVersion.get(() => ({statusCode: 200, body: '<html>proxy notice</html>'})),
          /No <release> in the metadata at https:/,
          'a body without metadata must be reported, not dereferenced'
        );
      } finally {
        parserVersion.value = cached;
      }
    });
    it('complains about metadata without a release element', () => {
      const cached = parserVersion.value;
      parserVersion.value = '';
      try {
        assert.throws(
          () => parserVersion.get(
            () => ({statusCode: 200, body: '<metadata><versioning/></metadata>'})
          ),
          /No <release> in the metadata/,
          'metadata without a release must be reported'
        );
      } finally {
        parserVersion.value = cached;
      }
    });
    it('keeps a two-part release as a string', () => {
      const cached = parserVersion.value;
      parserVersion.value = '';
      try {
        const got = parserVersion.get(() => ({
          statusCode: 200,
          body: '<metadata><versioning><release>1.0</release></versioning></metadata>'
        }));
        assert.strictEqual(got, '1.0', 'a numeric-looking release must stay a string');
      } finally {
        parserVersion.value = cached;
      }
    });
    it('answers without a version when Maven Central is unreachable', () => {
      const cached = parserVersion.value;
      parserVersion.value = '';
      try {
        const answered = parserVersion.get(() => {
          throw new Error('connect ENETUNREACH');
        });
        assert.strictEqual(answered, '', 'a transport error must answer with no version, not throw');
      } finally {
        parserVersion.value = cached;
      }
    });
    it('answers without a version when Maven Central returns a non-200 status', () => {
      const cached = parserVersion.value;
      parserVersion.value = '';
      try {
        const answered = parserVersion.get(
          () => ({statusCode: 503, body: 'Service Unavailable'})
        );
        assert.strictEqual(answered, '', 'a non-200 status must answer with no version, not throw');
      } finally {
        parserVersion.value = cached;
      }
    });
    it('caches the version after first fetch', () => {
      const first = parserVersion.get();
      const second = parserVersion.get();
      assert.strictEqual(first, second);
    });
  });
  describe('exists()', () => {
    beforeEach(() => {
      delete require.cache[require.resolve('../src/parser-version')];
      parserVersion = require('../src/parser-version');
    });
    it('returns true for a known valid version', function () {
      this.timeout(15000);
      const exists = parserVersion.exists('0.28.11');
      assert.strictEqual(exists, true, 'Version 0.28.11 should exist in Maven Central');
    });
    it('returns true for current default version', function () {
      this.timeout(15000);
      const fs = require('fs');
      const path = require('path');
      const defaultVersion = fs.readFileSync(
        path.join(__dirname, '../eo-version.txt'),
        'utf8'
      ).trim();
      const exists = parserVersion.exists(defaultVersion);
      assert.strictEqual(exists, true, `Default version ${defaultVersion} should exist`);
    });
    it('returns false for an obviously invalid version', function () {
      this.timeout(15000);
      const exists = parserVersion.exists('999.999.999');
      assert.strictEqual(exists, false, 'Version 999.999.999 should not exist');
    });
    it('returns false for undefined version', () => {
      const exists = parserVersion.exists(undefined);
      assert.strictEqual(exists, false, 'Undefined version should return false');
    });
    it('returns false for null version', () => {
      const exists = parserVersion.exists(null);
      assert.strictEqual(exists, false, 'Null version should return false');
    });
    it('returns false for empty string version', () => {
      const exists = parserVersion.exists('');
      assert.strictEqual(exists, false, 'Empty string version should return false');
    });
    it('returns false for "undefined" string', () => {
      const exists = parserVersion.exists('undefined');
      assert.strictEqual(exists, false, 'String "undefined" should return false');
    });
    it('constructs correct Maven Central URL', () => {
      const url = parserVersion.url('0.28.11');
      assert.strictEqual(
        url,
        'https://repo.maven.apache.org/maven2/org/eolang/eo-maven-plugin/0.28.11/eo-maven-plugin-0.28.11.pom',
        `URL ${url} should point to the eo-maven-plugin POM of 0.28.11`
      );
    });
    it('skips the check when the HTTP call throws a network error', () => {
      const exists = parserVersion.exists('0.28.11', () => {
        throw new Error('connection refused');
      });
      assert.strictEqual(exists, true, 'a network error must not be reported as a missing version');
    });
    it('skips the check when the HTTP call times out', () => {
      const exists = parserVersion.exists('0.28.11', () => {
        const error = new Error('socket timeout');
        error.code = 'ETIMEDOUT';
        throw error;
      });
      assert.strictEqual(exists, true, 'a timeout must not be reported as a missing version');
    });
    it('confirms the version when the HTTP status is 200', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 200}));
      assert.strictEqual(exists, true, 'a 200 response must confirm the version exists');
    });
    it('reports the version absent when the HTTP status is 404', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 404}));
      assert.strictEqual(exists, false, 'a confirmed 404 must report the version as absent');
    });
    it('assumes the version exists when Maven Central returns a transient 503', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 503}));
      assert.strictEqual(exists, true, 'a transient 503 must not be reported as a missing version');
    });
    it('assumes the version exists when Maven Central returns 429 rate limited', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 429}));
      assert.strictEqual(exists, true, 'a 429 rate limit must not be reported as a missing version');
    });
    it('assumes the version exists when Maven Central returns a 502 bad gateway', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 502}));
      assert.strictEqual(exists, true, 'a 502 bad gateway must not be reported as a missing version');
    });
    it('assumes the version exists for any other non-404 server error', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 500}));
      assert.strictEqual(exists, true, 'a 500 server error must not be reported as a missing version');
    });
    it('assumes the version exists when Maven Central answers with a 301 redirect', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 301}));
      assert.strictEqual(exists, true, 'a 301 redirect must not be reported as a missing version');
    });
    it('assumes the version exists when Maven Central answers with a 403 forbidden', () => {
      const exists = parserVersion.exists('0.28.11', () => ({statusCode: 403}));
      assert.strictEqual(exists, true, 'a 403 forbidden must not be reported as a missing version');
    });
    it('queries the correct POM URL even when the response is a transient error', () => {
      let queried;
      parserVersion.exists('0.31.0', (method, url) => {
        queried = url;
        return {statusCode: 503};
      });
      assert.strictEqual(
        queried,
        'https://repo.maven.apache.org/maven2/org/eolang/eo-maven-plugin/0.31.0/eo-maven-plugin-0.31.0.pom',
        'exists must query the POM URL even for a non-200 response'
      );
    });
    it('queries the Maven Central POM URL of the given version', () => {
      let queried;
      parserVersion.exists('0.30.0', (method, url) => {
        queried = url;
        return {statusCode: 200};
      });
      assert.strictEqual(
        queried,
        'https://repo.maven.apache.org/maven2/org/eolang/eo-maven-plugin/0.30.0/eo-maven-plugin-0.30.0.pom',
        'exists must query the POM URL of the requested version'
      );
    });
    it('does not query Maven Central for an undefined version', () => {
      let called = false;
      parserVersion.exists(undefined, () => {
        called = true;
        return {statusCode: 200};
      });
      assert.strictEqual(called, false, 'exists must not hit the network for an undefined version');
    });
  });
});
