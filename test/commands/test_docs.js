/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {runSync, parserVersion, homeTag, weAreOnline} = require('../helpers');
const generateDocs = require('../../src/commands/docs');

describe('docs', () => {
  const home = path.resolve('temp/test-docs');
  const parsed = path.resolve(home, '01-parse');
  const docs = path.join(home, 'docs');
  it('maps Windows device names to safe HTML filenames', () => {
    assert.strictEqual(generateDocs.htmlName('CON', 'win32'), '_CON');
    assert.strictEqual(generateDocs.htmlName('COM1', 'win32'), '_COM1');
    assert.strictEqual(generateDocs.htmlName('normal', 'win32'), 'normal');
    assert.strictEqual(generateDocs.htmlName('CON', 'linux'), 'CON');
  });
  beforeEach(() => {
    fs.rmSync(home, {recursive: true, force: true});
    fs.mkdirSync(parsed, {recursive: true});
  });
  /**
   * Tests that the 'docs' command generates HTML files in the docs directory.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('generates HTML files for files and packages', (done) => {
    const sample = path.join(parsed, 'foo', 'bar');
    fs.mkdirSync(sample, {recursive: true});
    const xmir1 = path.join(sample, 'test1.xmir');
    fs.writeFileSync(xmir1, '<program name="test" />');
    const xmir2 = path.join(sample, 'test2.xmir');
    fs.writeFileSync(xmir2, '<program name="test" />');
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    assert(fs.existsSync(docs), 'Expected the docs directory to be created but it is missing');
    const test1_html = path.join(docs, 'foo/bar/test1.html');
    assert(fs.existsSync(test1_html), `Expected file ${test1_html} but it was not created`);
    const test2_html = path.join(docs, 'foo/bar/test2.html');
    assert(fs.existsSync(test2_html), `Expected file ${test2_html} but it was not created`);
    const package_foo_bar_html = path.join(docs, 'package_foo.bar.html');
    assert(fs.existsSync(package_foo_bar_html), `Expected file ${package_foo_bar_html} but it was not created`);
    const packages_html = path.join(docs, 'packages.html');
    assert(fs.existsSync(packages_html), `Expected file ${packages_html} but it was not created`);
    const css_html = path.join(docs, 'styles.css');
    assert(fs.existsSync(css_html), `Expected file ${css_html} but it was not created`);
    const nested = fs.readFileSync(test1_html, 'utf-8');
    assert(
      nested.includes('<link href="../../styles.css"'),
      `Expected a relative stylesheet link in ${test1_html}, got: ${nested.slice(0, 200)}`
    );
    const top = fs.readFileSync(packages_html, 'utf-8');
    assert(
      top.includes('<link href="styles.css"'),
      `Expected a relative stylesheet link in ${packages_html}, got: ${top.slice(0, 200)}`
    );
    for (const page of [test1_html, test2_html, package_foo_bar_html, packages_html]) {
      const body = fs.readFileSync(page, 'utf-8');
      assert(
        !/<link href="[^"]*[\\:]/.test(body),
        `Stylesheet link in ${page} is a filesystem path, not a URL: ${body.slice(0, 200)}`
      );
    }
    done();
  });
  it('keeps object pages separate from package summaries', (done) => {
    const package_dir = path.join(parsed, 'foo');
    fs.mkdirSync(package_dir, {recursive: true});
    for (const name of ['package_foo', 'packages', 'packages-object']) {
      fs.writeFileSync(path.join(parsed, `${name}.xmir`), `<program name="${name}" />`);
    }
    fs.writeFileSync(path.join(package_dir, 'nested.xmir'), '<program name="nested" />');
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const pages = [
      path.join(docs, 'package_foo.html'),
      path.join(docs, 'packages-object.html'),
      path.join(docs, '_eoc-conflicts/objects/packages.html'),
      path.join(docs, '_eoc-conflicts/packages/foo.html'),
      path.join(docs, 'packages.html')
    ];
    assert.strictEqual(new Set(pages).size, pages.length, 'Generated paths must be unique');
    for (const page of pages) {
      assert(fs.existsSync(page), `Expected generated page ${page}`);
    }
    done();
  });
  /**
   * Tests that a second documentation build preserves custom styles.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('preserves custom styles on repeated builds', (done) => {
    fs.writeFileSync(path.join(parsed, 'app.xmir'), '<program name="app" />');
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const css = path.join(docs, 'styles.css');
    const custom = 'body { color: rebeccapurple; }\n';
    fs.writeFileSync(css, custom);
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    assert.strictEqual(
      fs.readFileSync(css, 'utf-8'),
      custom,
      'Expected a repeated build to preserve the existing stylesheet'
    );
    done();
  });
  it('refuses to overwrite a file through a documentation symlink', async function() {
    if (process.platform === 'win32') {
      this.skip();
    }
    fs.writeFileSync(path.join(parsed, 'sample.xmir'), '<program name="sample" />');
    fs.mkdirSync(docs, {recursive: true});
    const outside = path.join(home, 'outside.html');
    fs.writeFileSync(outside, 'keep this content');
    fs.symlinkSync(outside, path.join(docs, 'sample.html'), 'file');
    await assert.rejects(generateDocs({target: home}), /symbolic link/);
    assert.strictEqual(fs.readFileSync(outside, 'utf-8'), 'keep this content');
  });
  /**
   * Tests that repeated docs builds remove pages for deleted XMIR files.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('removes stale generated pages and keeps custom HTML and styles', (done) => {
    const sample = path.join(parsed, 'pkg');
    fs.mkdirSync(sample, {recursive: true});
    const stale = path.join(sample, 'stale.xmir');
    fs.writeFileSync(stale, '<program name="stale" />');
    fs.writeFileSync(path.join(sample, 'current.xmir'), '<program name="current" />');
    const run = () => runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    fs.mkdirSync(docs, {recursive: true});
    const custom_page = path.join(docs, 'manual.html');
    const custom_html = '<!DOCTYPE html><html><body><!-- eoc docs page -->Manual page</body></html>';
    fs.writeFileSync(custom_page, custom_html);
    run();
    assert.strictEqual(fs.readFileSync(custom_page, 'utf-8'), custom_html);
    const nested_page = path.join(docs, 'pkg', 'manual.html');
    fs.writeFileSync(nested_page, custom_html);
    const stale_page = path.join(docs, 'pkg', 'stale.html');
    const current_page = path.join(docs, 'pkg', 'current.html');
    assert(fs.existsSync(stale_page), 'Expected the first build to create the stale object page');
    const css = path.join(docs, 'styles.css');
    const custom = 'body { color: rebeccapurple; }\n';
    fs.writeFileSync(css, custom);
    fs.unlinkSync(stale);
    run();
    assert(!fs.existsSync(stale_page), 'A deleted XMIR file must not leave an old object page');
    assert(fs.existsSync(current_page), 'The current object page must still be generated');
    assert.strictEqual(fs.readFileSync(css, 'utf-8'), custom);
    assert.strictEqual(fs.readFileSync(custom_page, 'utf-8'), custom_html);
    assert.strictEqual(fs.readFileSync(nested_page, 'utf-8'), custom_html);
    fs.unlinkSync(path.join(sample, 'current.xmir'));
    run();
    assert(!fs.existsSync(current_page), 'The removed package must not keep its object page');
    assert(!fs.existsSync(path.join(docs, 'package_pkg.html')));
    assert.strictEqual(fs.readFileSync(nested_page, 'utf-8'), custom_html);
    done();
  });
  /**
   * Tests that a root-level XMIR is not assigned the "." filesystem
   * marker as its package name.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('does not expose "." as a package for root-level XMIR', (done) => {
    fs.writeFileSync(
      path.join(parsed, 'app.xmir'),
      '<program name="app" />'
    );
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const app_html = path.join(docs, 'app.html');
    assert(
      fs.existsSync(app_html),
      `Expected root object page ${app_html} but it was not created`
    );
    const invalid_package = path.join(docs, 'package_..html');
    assert(
      !fs.existsSync(invalid_package),
      `Unexpected package page ${invalid_package}`
    );
    const summary = fs.readFileSync(
      path.join(docs, 'summary.xml'),
      'utf-8'
    );
    assert(
      summary.includes('packages="0"'),
      'Expected no package for a root-level XMIR'
    );
    assert(
      summary.includes('objects="1"'),
      'Expected the root-level object to remain in the object count'
    );
    assert(
      !summary.includes('<package name=".">'),
      'The filesystem marker "." must not be exposed as a package name'
    );
    done();
  });
  /**
   * Tests that a root object named like a package summary keeps its own page.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('keeps a root object apart from the summary of a package', (done) => {
    fs.mkdirSync(path.join(parsed, 'foo'), {recursive: true});
    fs.writeFileSync(path.join(parsed, 'package_foo.xmir'), '<program name="package_foo" />');
    fs.writeFileSync(path.join(parsed, 'foo', 'bar.xmir'), '<program name="bar" />');
    runSync(['docs', '--verbose', '-s', path.resolve(home, 'src'), '-t', home]);
    const summary = fs.readFileSync(path.join(docs, '_eoc-conflicts', 'packages', 'foo.html'), 'utf-8');
    assert(
      summary.includes('foo package documentation'),
      'The package summary must not be replaced by the root object'
    );
    const object = fs.readFileSync(path.join(docs, 'package_foo.html'), 'utf-8');
    assert(
      object.includes('package_foo documentation'),
      'The root object must get a page of its own'
    );
    done();
  });
  /**
   * Tests that two root objects never share one page.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('keeps the root packages object apart from a root object packages-object', (done) => {
    fs.writeFileSync(path.join(parsed, 'packages.xmir'), '<program name="packages" />');
    fs.writeFileSync(path.join(parsed, 'packages-object.xmir'), '<program name="packages-object" />');
    runSync(['docs', '--verbose', '-s', path.resolve(home, 'src'), '-t', home]);
    const own = fs.readFileSync(path.join(docs, 'packages-object.html'), 'utf-8');
    assert(own.includes('packages-object documentation'), 'The object keeps the page of its own name');
    const root = fs.readFileSync(path.join(docs, '_eoc-conflicts', 'objects', 'packages.html'), 'utf-8');
    assert(root.includes('packages documentation'), 'The packages object moves to the free page');
    done();
  });
  /**
   * Tests that 'docs' does not crash for a package whose name is an
   * inherited object property, such as 'constructor'.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('generates HTML for a package named after an object prototype member', (done) => {
    const sample = path.join(parsed, 'constructor');
    fs.mkdirSync(sample, {recursive: true});
    fs.writeFileSync(path.join(sample, 'foo.xmir'), '<program name="test" />');
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const package_html = path.join(docs, 'package_constructor.html');
    assert(fs.existsSync(package_html), `Expected file ${package_html} but it was not created`);
    done();
  });
  /**
   * Tests that the 'docs' command generates a summary.xml with correct counts.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('generates summary XML with correct package and object counts', (done) => {
    const sample = path.join(parsed, 'foo', 'bar');
    fs.mkdirSync(sample, {recursive: true});
    fs.writeFileSync(path.join(sample, 'test1.xmir'), '<program name="test" />');
    fs.writeFileSync(path.join(sample, 'test2.xmir'), '<program name="test" />');
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const summary = path.join(docs, 'summary.xml');
    assert(fs.existsSync(summary), `Expected file ${summary} but it was not created`);
    const content = fs.readFileSync(summary, 'utf-8');
    assert(content.includes('packages="1"'), 'Expected 1 package in summary.xml');
    assert(content.includes('objects="2"'), 'Expected 2 objects in summary.xml');
    assert(content.includes('<package name="foo.bar">'), 'Expected package foo.bar in summary.xml');
    assert(content.includes('<object name="test1"/>'), 'Expected object test1 in summary.xml');
    assert(content.includes('<object name="test2"/>'), 'Expected object test2 in summary.xml');
    done();
  });
  it('rejects filenames with characters forbidden by XML 1.0', async function () {
    if (process.platform === 'win32') {
      this.skip();
    }
    const sample = path.join(parsed, 'pkg');
    fs.mkdirSync(sample, {recursive: true});
    fs.writeFileSync(path.join(sample, 'bad\u0001.xmir'), '<program name="test" />');
    await assert.rejects(
      generateDocs({target: home, sources: path.resolve(home, 'src')}),
      /Character U\+0001 is not allowed in XML 1\.0/
    );
  });
  /**
   * Tests that the summary lists root objects as well as packaged objects.
   */
  it('lists root objects without introducing a fake package', async () => {
    fs.writeFileSync(path.join(parsed, 'root.xmir'), '<program name="root" />');
    fs.mkdirSync(path.join(parsed, 'pkg'), {recursive: true});
    fs.writeFileSync(path.join(parsed, 'pkg', 'nested.xmir'), '<program name="nested" />');
    await generateDocs({target: home});
    const summary = fs.readFileSync(path.join(docs, 'summary.xml'), 'utf-8');
    assert(summary.includes('<eodoc packages="1" objects="2">'), summary);
    assert(summary.includes('  <object name="root"/>'), summary);
    assert(summary.includes('<package name="pkg">'), summary);
    assert(summary.includes('    <object name="nested"/>'), summary);
    assert(!summary.includes('<package name=".">'), summary);
    assert(!fs.existsSync(path.join(docs, 'package_..html')));
  });
  /**
   * Tests that the 'docs' command reports the real summary path, rather
   * than the literal "%s" left over by a printf-style call.
   * @return {Promise} of the docs command, resolved to its summary message
   */
  it('reports the path of the generated summary', async () => {
    const sample = path.join(parsed, 'foo', 'bar');
    fs.mkdirSync(sample, {recursive: true});
    fs.writeFileSync(path.join(sample, 'test1.xmir'), '<program name="test" />');
    const expected = path.relative(process.cwd(), path.join(docs, 'summary.xml'));
    const message = await generateDocs({target: home, sources: path.resolve(home, 'src')});
    assert(
      message.includes(expected),
      `Expected "${message}" to contain "${expected}"`
    );
  });
  /**
   * Tests exact object title and signature rendering in generated HTML.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('renders exact object titles and signatures', (done) => {
    const sample = path.join(parsed, 'foo');
    fs.mkdirSync(sample, {recursive: true});
    const xmir = path.join(sample, 'test1.xmir');
    fs.writeFileSync(
      xmir,
      fs.readFileSync(path.join(__dirname, '..', 'resources', 'test1.xmir')).toString()
    );
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const html = path.join(docs, 'foo/test1.html');
    const content = fs.readFileSync(html, 'utf-8');
    const expected = [
      '<h1 class="object-title">app</h1>',
      '<p class="object-sign">app(args)</p>',
      '<h1 class="object-title">app.test_obj</h1>',
      '<p class="object-sign">app.test_obj()</p>',
    ];
    for (const fragment of expected) {
      assert(
        content.includes(fragment),
        `Expected exact HTML fragment "${fragment}" in ${html}`
      );
    }
    done();
  });
  /**
   * Tests that the 'docs' command generates expected comments from XMIR to HTML.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('generates necessary comments from XMIR to HTML', (done) => {
    const sample = path.join(parsed, 'foo');
    fs.mkdirSync(sample, {recursive: true});
    const xmir1 = path.join(sample, 'test1.xmir');
    fs.writeFileSync(xmir1, fs.readFileSync(path.join(__dirname, '..', 'resources', 'test1.xmir')).toString());
    const xmir2 = path.join(sample, 'test2.xmir');
    fs.writeFileSync(xmir2, fs.readFileSync(path.join(__dirname, '..', 'resources', 'test2.xmir')).toString());
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    assert(fs.existsSync(docs), 'Expected the docs directory to be created but it is missing');
    const test1_html = path.join(docs, 'foo/test1.html');
    assert(fs.existsSync(test1_html), `Expected file ${test1_html} but it was not created`);
    const test1_content = fs.readFileSync(test1_html);
    assert(test1_content.includes('This is documentation for app'), `Expected documentation but it was not found in ${test1_html}`);
    assert(test1_content.includes('First docs line'), `Expected documentation but it was not found in ${test1_html}`);
    assert(test1_content.includes('Second docs line'), `Expected documentation but it was not found in ${test1_html}`);
    const package_html = path.join(docs, 'package_foo.html');
    assert(fs.existsSync(package_html), `Expected file ${package_html} but it was not created`);
    const package_content = fs.readFileSync(package_html);
    assert(package_content.includes('This is documentation for app'), `Expected documentation but it was not found in ${package_html}`);
    assert(package_content.includes('First docs line'), `Expected documentation but it was not found in ${package_html}`);
    assert(package_content.includes('Second docs line'), `Expected documentation but it was not found in ${package_html}`);
    assert(package_content.includes('Second test app'), `Expected documentation but it was not found in ${package_html}`);
    const packages_html = path.join(docs, 'packages.html');
    assert(fs.existsSync(packages_html), `Expected file ${packages_html} but it was not created`);
    const packages_content = fs.readFileSync(packages_html);
    assert(packages_content.includes('This is documentation for app'), `Expected documentation but it was not found in ${packages_html}`);
    assert(packages_content.includes('First docs line'), `Expected documentation but it was not found in ${packages_html}`);
    assert(packages_content.includes('Second docs line'), `Expected documentation but it was not found in ${packages_html}`);
    assert(packages_content.includes('Second test app'), `Expected documentation but it was not found in ${packages_html}`);
    done();
  });
  /**
   * Tests that the 'docs' command does not generate unnecessary comments from XMIR to HTML.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('does not generate unnecessary comment from XMIR to HTML', (done) => {
    const sample = parsed;
    fs.mkdirSync(sample, {recursive: true});
    const xmir = path.join(sample, 'test.xmir');
    fs.writeFileSync(xmir, fs.readFileSync(path.join(__dirname, '..', 'resources', 'test3.xmir')).toString());
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    assert(fs.existsSync(docs), 'Expected the docs directory to be created but it is missing');
    const test_html = path.join(docs, 'test.html');
    assert(fs.existsSync(test_html), `Expected file ${test_html} but it was not created`);
    const test_content = fs.readFileSync(test_html);
    assert(!test_content.includes('Not docs'), `Unnecessary comment found in ${test_html}`);
    done();
  });
  /**
   * Tests that the 'docs' command does not generate test to HTML.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('does not generate tests to HTML', (done) => {
    const sample = parsed;
    fs.mkdirSync(sample, {recursive: true});
    const xmir = path.join(sample, 'test.xmir');
    fs.writeFileSync(xmir, fs.readFileSync(path.join(__dirname, '..', 'resources', 'test4.xmir')).toString());
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    assert(fs.existsSync(docs), 'Expected the docs directory to be created but it is missing');
    const test_html = path.join(docs, 'test.html');
    assert(fs.existsSync(test_html), `Expected file ${test_html} but it was not created`);
    const test_content = fs.readFileSync(test_html);
    assert(!test_content.includes('Tests this comment is not in docs.'), `Unnecessary comment found in ${test_html}`);
    done();
  });
  /**
   * Tests that the 'docs' command does not generate completely empty HTML for empty docblocks.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('does not generate empty HTML for empty docblocks', (done) => {
    const sample = parsed;
    fs.mkdirSync(sample, {recursive: true});
    const xmir = path.join(sample, 'test.xmir');
    fs.writeFileSync(xmir, fs.readFileSync(path.join(__dirname, '..', 'resources', 'test5.xmir')).toString());
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    assert(fs.existsSync(docs), 'Expected the docs directory to be created but it is missing');
    const test_html = path.join(docs, 'test.html');
    assert(fs.existsSync(test_html), `Expected file ${test_html} but it was not created`);
    const test_content = fs.readFileSync(test_html).toString();
    const text_only = test_content.replace(/<[^>]*>/g, '')
      .replace(/\s+/g, '');
    assert(text_only.length > 0);
    done();
  });
  /**
   * Tests that the 'docs' command generates markdown correctly.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('generates markdown correctly', (done) => {
    const sample = parsed;
    fs.mkdirSync(sample, {recursive: true});
    const xmir = path.join(sample, 'test.xmir');
    fs.writeFileSync(xmir, fs.readFileSync(path.join(__dirname, '..', 'resources', 'test6.xmir')).toString());
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    assert(fs.existsSync(docs), 'Expected the docs directory to be created but it is missing');
    const test_html = path.join(docs, 'test.html');
    assert(fs.existsSync(test_html), `Expected file ${test_html} but it was not created`);
    const test_content = fs.readFileSync(test_html);
    assert(test_content.includes('<strong>Strong test</strong>'), `Markdown not processed correctly in ${test_html}`);
    assert(test_content.includes('<code>Code test</code>'), `Markdown not processed correctly in ${test_html}`);
    done();
  });
  /**
   * Tests that escaped HTML entities in EO Markdown code spans are not escaped twice.
   * @param {Mocha.Done} done - Callback signaling completion
   */
  it('renders EO code spans without double escaping', (done) => {
    const fixture = fs.readFileSync(
      path.join(__dirname, '..', 'resources', 'test6.xmir'), 'utf-8'
    );
    const marker = '**Strong test**\\n`Code test`';
    assert(fixture.includes(marker), 'Expected Markdown fixture to contain the replacement marker');
    const xmir = fixture.replace(
      marker,
      'Use `5.plus 6 &gt; sum`\\nwhen `a &lt; b &amp;&amp; c` and literal `&amp;lt;` and `&amp;amp;`'
    );
    fs.writeFileSync(path.join(parsed, 'code-spans.xmir'), xmir);
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const page = fs.readFileSync(path.join(docs, 'code-spans.html'), 'utf-8');
    assert(page.includes('<code>5.plus 6 &gt; sum</code>'), page);
    assert(page.includes('<code>a &lt; b &amp;&amp; c</code>'), page);
    assert(!page.includes('<code>5.plus 6 &amp;gt; sum</code>'), page);
    assert(!page.includes('<code>a &amp;lt; b &amp;amp;&amp;amp; c</code>'), page);
    assert(page.includes('<code>&amp;lt;</code>'), page);
    assert(page.includes('<code>&amp;amp;</code>'), page);
    done();
  });
  /**
   * Tests that unsafe URL schemes in Markdown are rendered as plain text.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('does not generate links with unsafe URL schemes', (done) => {
    const fixture = fs.readFileSync(
      path.join(__dirname, '..', 'resources', 'test6.xmir'), 'utf-8'
    );
    const marker = '**Strong test**\\n`Code test`';
    assert(fixture.includes(marker), 'Expected Markdown fixture to contain the replacement marker');
    const xmir = fixture.replace(
      marker,
      '[safe](https://example.com)\\n[unsafe](javascript:alert(1))\\n' +
        '[encoded](javascript&#58;alert(1))\\n[escaped](java%73cript:alert(1))'
    );
    const filename = path.join(parsed, 'unsafe-link.xmir');
    fs.writeFileSync(filename, xmir);
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const page = fs.readFileSync(path.join(docs, 'unsafe-link.html'), 'utf-8');
    assert(page.includes('<a href="https://example.com">safe</a>'), page);
    assert(!/href="[^"]*(?:javascript|vbscript|data)/i.test(page), page);
    assert(page.includes('unsafe') && page.includes('encoded') && page.includes('escaped'), page);
    done();
  });
  /**
   * Tests that createXmirHtmlBlock keeps the original error as the cause
   * when the XSL transform fails, instead of silently discarding it.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('preserves the original error as the cause when the XSL transform fails', (done) => {
    const bad = path.join(parsed, 'bad.xmir');
    fs.writeFileSync(bad, 'not valid xmir <<<');
    let thrown;
    try {
      generateDocs.createXmirHtmlBlock(bad);
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown.cause instanceof Error, 'the wrapper must keep the original XSL error as its cause');
    done();
  });
  /**
   * Tests that the original error survives to the top of the docs command,
   * rather than being dropped by the outer catch block.
   * @return {Promise} of the docs command run against a broken XMIR
   */
  it('surfaces the original error as the cause when docs fails', async () => {
    const sample = path.join(parsed, 'pkg');
    fs.mkdirSync(sample, {recursive: true});
    fs.writeFileSync(path.join(sample, 'bad.xmir'), 'not valid xmir <<<');
    let thrown;
    try {
      await generateDocs({target: home, sources: path.resolve(home, 'src')});
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown.cause instanceof Error, 'docs must surface the original XSL error as its cause');
  });
  /**
   * Tests that the wrapper message is derived from the original error,
   * so the failure text is not lost alongside the cause.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('embeds the original error text in the wrapper message', (done) => {
    const bad = path.join(parsed, 'bad.xmir');
    fs.writeFileSync(bad, 'not valid xmir <<<');
    let thrown;
    try {
      generateDocs.createXmirHtmlBlock(bad);
    } catch (error) {
      thrown = error;
    }
    assert.ok(
      thrown.message.includes(thrown.cause.message),
      'the wrapper message must embed the original error text'
    );
    done();
  });
  /**
   * Tests that comments are attached to objects by the default parser, which
   * puts a comment on its own line, not on the line of the object.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('documents an object parsed by the default parser', function(done) {
    weAreOnline.call(this, () => {
      const root = path.resolve('temp/test-docs-default-parser');
      fs.rmSync(root, {recursive: true, force: true});
      fs.mkdirSync(path.resolve(root, 'src'), {recursive: true});
      fs.writeFileSync(
        path.resolve(root, 'src/hello.eo'),
        [
          '# My first object in EO!', '',
          '+architect you@example.com', '+home https://github.com/you/hello', '+version 0.0.1', '',
          '[args] > hello', '  [] > inner', '    42 > @', '  [] > bare', '    43 > @',
          '  Q.stdout > @', '    "Hello, world!\\n"', '',
        ].join('\n')
      );
      runSync(['parse', `--parser=${parserVersion}`, `--home-tag=${homeTag}`,
        '-s', path.resolve(root, 'src'), '-t', path.resolve(root, 'target')]);
      runSync(['docs', '-s', path.resolve(root, 'src'), '-t', path.resolve(root, 'target')]);
      const page = fs.readFileSync(path.resolve(root, 'target/docs/hello.html'), 'utf-8');
      assert(page.includes('My first object in EO!'), page);
      assert(page.includes('hello(v🌵args)'), page);
      assert(!page.includes('hello.inner('), page);
      assert(!page.includes('hello.bare('), page);
      done();
    });
  });
  it('does not leak a comment on an unnamed argument to a later declaration', () => {
    const xmir = path.join(parsed, 'unnamed-arg-comment.xmir');
    fs.writeFileSync(
      xmir,
      [
        '<object>',
        '  <comments><comment line="3">Argument comment</comment></comments>',
        '  <o name="app" line="1">',
        '    <o name="φ" base="Q.seq" line="2">',
        '      <o base="Q.foo" line="4"/>',
        '    </o>',
        '    <o name="bare" line="6"/>',
        '  </o>',
        '</object>',
        '',
      ].join('\n')
    );
    const html = generateDocs.createXmirHtmlBlock(xmir);
    assert.strictEqual(html, '<article class="app-block"></article>');
  });
  /**
   * Tests that every package 'docs.js' requires is declared by 'eoc' itself
   * and resolves, instead of being reached transitively through 'eo2js'.
   */
  it('declares every package it requires', () => {
    const source = path.join(__dirname, '..', '..', 'src', 'commands', 'docs.js');
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf-8'));
    const required = [...fs.readFileSync(source, 'utf-8').matchAll(/require\('(?<name>[^.'][^']*)'\)/g)]
      .map((match) => match.groups.name)
      .filter((name) => !require('module').builtinModules.includes(name));
    assert.notStrictEqual(required.length, 0, 'no external requires were found in docs.js');
    required.forEach((name) => {
      assert.ok(pkg.dependencies[name], `${name} is required by docs.js but not in package.json dependencies`);
      assert.doesNotThrow(
        () => require.resolve(name, {paths: [path.dirname(source)]}),
        `${name} is declared but does not resolve`
      );
    });
  });
  /**
   * Tests that an ampersand in a name reaches the page as an entity.
   * @param {Mocha.Done} done - Mocha callback signaling asynchronous completion
   */
  it('escapes an ampersand in a name', (done) => {
    fs.writeFileSync(
      path.join(parsed, 'a&b.xmir'),
      '<program name="a&amp;b" />'
    );
    runSync([
      'docs',
      '--verbose',
      '-s', path.resolve(home, 'src'),
      '-t', home,
    ]);
    const page = fs.readFileSync(path.join(docs, 'a&b.html'), 'utf-8');
    assert(
      page.includes('<h1>a&amp;b documentation</h1>'),
      `Expected the name escaped in the heading, got: ${page.slice(0, 400)}`
    );
    done();
  });
});
