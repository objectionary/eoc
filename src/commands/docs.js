/*
 * SPDX-FileCopyrightText: Copyright (c) 2022-2026 Objectionary.com
 * SPDX-License-Identifier: MIT
 */

const fs = require('fs');
const path = require('path');
const SaxonJS = require('saxon-js');
const { marked } = require('marked');
const {elapsed} = require('../elapsed');
const {findFiles, assertNoSymlinkPath, safeWriteFile} = require('../files');
const generatedPageHeader = '<!DOCTYPE html>\n<!-- eoc docs page -->';

/**
 * Escape special XML characters.
 * @param {String} str - Raw string
 * @return {String} XML-safe string
 */
function xmlEscape(str) {
  for (const character of str) {
    const code = character.codePointAt(0);
    const valid = code === 0x09 || code === 0x0A || code === 0x0D ||
      (code >= 0x20 && code <= 0xD7FF) ||
      (code >= 0xE000 && code <= 0xFFFD) ||
      (code >= 0x10000 && code <= 0x10FFFF);
    if (!valid) {
      const hex = code.toString(16).toUpperCase().padStart(4, '0');
      throw new Error(`Character U+${hex} is not allowed in XML 1.0`);
    }
  }
  return str.replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Make an object page name safe for Windows device basenames.
 * @param {String} name - EO object name
 * @param {String} platform - Operating system platform
 * @return {String} Safe HTML filename without extension
 */
function htmlName(name, platform = process.platform) {
  const device = /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[1-9¹²³]|lpt[1-9¹²³])$/i;
  return platform === 'win32' && device.test(name) ? `_${name}` : name;
}

/**
 * Applies XSLT to XMIR
 * @param {String} xmir - Text of XMIR file
 * @param {String} xsl - Text of XSL file
 * @return {String} HTML document
 */
function transformDocument(xmir, xsl) {
  const html = SaxonJS.XPath.evaluate(
    `transform(
        map {
            'source-node' : parse-xml($xml),
            'stylesheet-text' : $xslt,
            'delivery-format' : 'serialized'
        }
    )?output`,
    null,
    {
      params : {
        'xml' : xmir,
        'xslt' : xsl
      }
    }
  );
  return html;
}

/**
 * Whether a URL used by a Markdown link can load active content.
 * @param {String} href - Link URL from the Markdown renderer
 * @return {Boolean} True if the URL does not use an active-content scheme
 */
function safeMarkdownUrl(href) {
  let normalized;
  try {
    const decoded = href.replace(
      /&(?:#(?:\d+)|#x[0-9a-f]+|\w+);?/gi,
      entity => {
        const value = entity.slice(1).replace(/;$/, '').toLowerCase();
        if (value === 'colon') {
          return ':';
        }
        if (value.charAt(0) !== '#') {
          return '';
        }
        return String.fromCharCode(
          value.charAt(1) === 'x' ? parseInt(value.substring(2), 16) : Number(value.substring(1))
        );
      }
    );
    normalized = decodeURIComponent(decoded).replace(/[^\w:]/g, '').toLowerCase();
  } catch {
    return false;
  }
  return !/^(?:javascript|vbscript|data):/.test(normalized);
}

/**
 * Converts Markdown blocks in documentation to HTML
 * @param {String} html - text of HTML file
 * @return {String} HTML document
 */
function convertMarkdownToHtml(html) {
  const regex = /(?<opening_tag><div\s+class\s*=\s*["']object-desc["'][^>]*>)(?<content>[\s\S]*?)(?<closing_tag><\/div>)/gi;
  const renderer = new marked.Renderer();
  const link = renderer.link.bind(renderer);
  renderer.link = (href, title, text) => {
    if (!safeMarkdownUrl(href)) {
      return text;
    }
    return link(href, title, text);
  };
  const codespan = renderer.codespan.bind(renderer);
  // XSLT has already escaped description text once; decode one layer before
  // Marked escapes the code span for HTML, preserving author-written entities.
  renderer.codespan = (code) => codespan(
    code.replace(/&(?:amp|lt|gt);/g, (entity) => ({
      '&amp;': '&',
      '&lt;': '<',
      '&gt;': '>'
    }[entity]))
  );
  const converted_html = html.replace(
    regex,
    (match, opening_tag, content, closing_tag) =>
      `${opening_tag}${marked.parse(content, {renderer})}${closing_tag}`
  );
  return converted_html;
}

/**
 * Removes generated pages that were not written during this docs build.
 * @param {String} root - Target directory
 * @param {String} directory - Docs output directory
 * @param {Set} generated - HTML files produced during the build
 */
function removeStaleHtml(root, directory, generated) {
  assertNoSymlinkPath(root, directory);
  for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      removeStaleHtml(root, file, generated);
    } else if (entry.isFile() && path.extname(entry.name) === '.html' && !generated.has(file)
      && fs.readFileSync(file, 'utf-8').startsWith(generatedPageHeader)) {
      assertNoSymlinkPath(root, file);
      fs.unlinkSync(file);
    }
  }
}

/**
 * Creates documentation block from given XMIR
 * @param {String} filepath - path of XMIR
 * @return {String} HTML block
 */
function createXmirHtmlBlock(filepath) {
  try {
    const xmir = fs.readFileSync(filepath).toString();
    const xsl = fs.readFileSync(path.join(__dirname, '..', 'resources', 'xmir-transformer.xsl')).toString();
    return convertMarkdownToHtml(transformDocument(xmir, xsl));
  } catch(error) {
    throw new Error(`Error while applying XSL to XMIR: ${error.message}`, {cause: error});
  }
}

/**
 * The stylesheet link of a page, relative to the directory that page
 * is written into, with forward slashes, since a URL wants them on
 * every platform.
 * @param {String} page - Path of the HTML file being written
 * @param {String} css - Path of the stylesheet
 * @return {String} The value for the "href" attribute
 */
function cssLink(page, css) {
  return path.relative(path.dirname(page), css).split(path.sep).join('/');
}

/**
 * Generates Package HTML
 * @param {String} name - Package name
 * @param {String[]} htmls - Array of xmirs htmls
 * @param {String} css - Stylesheet link, relative to the page
 * @return {String} HTML of the package
 */
function generatePackageHtml(name, htmls, css) {
  htmls = htmls.filter(item => item !== '<article class="app-block"></article>');
  const date = new Date();
  return `${generatedPageHeader}
    <html>
      <head>
        <link href="${css}" rel="stylesheet" type="text/css">
        <link rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/tacit-css@1.9.1/dist/tacit-css.min.css"/>
      </head>
      <body>
        <section>
          <header>
            <nav>
              <h1>${xmlEscape(name)} documentation</h1>
              <p>Creation date: ${date.toUTCString()}</p>
            </nav>
          </header>
          ${htmls.join('\n')}
        </section>
      </body>
    </html>`;
}

/**
 * Wraps given html body
 * @param {String} name - File name
 * @param {String} html - HTML body
 * @param {String} css - Stylesheet link, relative to the page
 * @return {String} Ready HTML
 */
function wrapHtml(name, html, css) {
  return generatePackageHtml(name, [html], css);
}

/**
 * Make a normalized key for comparing output paths on case-insensitive filesystems.
 * @param {string} file - Path to normalize
 * @return {string} Normalized output key
 */
function outputKey(file) {
  return path.resolve(file).toLowerCase();
}

/**
 * Select a unique fallback path for an output that collides with another page.
 * @param {string} output - Documentation output directory
 * @param {string} kind - Output kind
 * @param {string} relative - Relative page path
 * @param {Set} reserved - Original output paths
 * @param {Set} used - Paths already assigned
 * @return {string} Unique fallback path
 */
function fallbackPath(output, kind, relative, reserved, used) {
  const parsed = path.parse(relative);
  let suffix = '';
  let index = 0;
  let candidate;
  do {
    const name = path.join(parsed.dir, `${parsed.name}${suffix}${parsed.ext}`);
    candidate = path.join(output, '_eoc-conflicts', kind, name);
    suffix = `-${++index}`;
  } while (reserved.has(outputKey(candidate)) || used.has(outputKey(candidate)));
  return candidate;
}

/**
 * Assign the requested path or a unique fallback when it is already taken.
 * @param {string} requested - Requested output path
 * @param {string} output - Documentation output directory
 * @param {string} kind - Output kind
 * @param {string} relative - Relative page path
 * @param {Set} reserved - Original output paths
 * @param {Set} used - Paths already assigned
 * @return {string} Assigned output path
 */
function assignOutputPath(requested, output, kind, relative, reserved, used) {
  let selected = requested;
  if (used.has(outputKey(selected))) {
    selected = fallbackPath(output, kind, relative, reserved, used);
  }
  used.add(outputKey(selected));
  return selected;
}

/**
 * Command to generate documentation.
 * @param {Hash} opts - All options
 * @return {Promise<String>} Resolves to the message reporting the summary path
 */
module.exports = function(opts) {
  return elapsed(async (tracked) => {
    try {
      const input = path.resolve(opts.target, '01-parse');
      const output = path.resolve(opts.target, 'docs');
      assertNoSymlinkPath(opts.target, output);
      fs.mkdirSync(output, {recursive: true});
      const css = path.join(output, 'styles.css');
      if (fs.existsSync(css)) {
        assertNoSymlinkPath(opts.target, css);
      } else {
        safeWriteFile(opts.target, css, '');
      }
      const packages_info = new Map();
      const all_xmir_htmls = [];
      const root_names = [];
      const xmirs = findFiles(input, '.xmir').sort();
      const object_pages = new Map();
      const object_candidates = [];
      const package_names = new Set();
      for (const xmir of xmirs) {
        const relative = path.relative(input, xmir);
        const name = path.parse(xmir).name;
        const html = path.join(path.dirname(relative), `${htmlName(name)}.html`);
        const requested = name === 'packages' && path.dirname(relative) === '.'
          ? path.join(output, 'packages-object.html') : path.join(output, html);
        object_candidates.push({xmir, requested, relative: html});
        const package_dir = path.dirname(relative);
        if (package_dir !== '.') {
          package_names.add(package_dir.split(path.sep).join('.'));
        }
      }
      const package_candidates = [...package_names].sort().map((name) => ({
        name,
        requested: path.join(output, `package_${name}.html`),
        relative: `${htmlName(name)}.html`
      }));
      const static_paths = [
        css,
        path.join(output, 'packages.html'),
        path.join(output, 'summary.xml')
      ];
      const reserved = new Set([
        ...static_paths,
        ...object_candidates.map(item => item.requested),
        ...package_candidates.map(item => item.requested)
      ].map(outputKey));
      const used = new Set(static_paths.map(outputKey));
      for (const page of object_candidates) {
        object_pages.set(page.xmir, assignOutputPath(
          page.requested, output, 'objects', page.relative, reserved, used
        ));
      }
      const package_pages = new Map();
      for (const page of package_candidates) {
        package_pages.set(page.name, assignOutputPath(
          page.requested, output, 'packages', page.relative, reserved, used
        ));
      }
      for (const xmir of xmirs) {
        const relative = path.relative(input, xmir);
        const name = path.parse(xmir).name;
        const xmir_html = createXmirHtmlBlock(xmir);
        const page = object_pages.get(xmir);
        safeWriteFile(opts.target, page, wrapHtml(name, xmir_html, cssLink(page, css)));
        const package_dir = path.dirname(relative);
        if (package_dir === '.') {
          root_names.push(name);
        } else {
          const package_name = package_dir.split(path.sep).join('.');
          const html_package = package_pages.get(package_name);
          if (!packages_info.has(package_name)) {
            packages_info.set(package_name, {
              xmir_htmls : [],
              names: [],
              path: html_package
            });
          }
          packages_info.get(package_name).xmir_htmls.push(xmir_html);
          packages_info.get(package_name).names.push(name);
        }
        all_xmir_htmls.push(xmir_html);
      }
      for (const [package_name, info] of packages_info) {
        safeWriteFile(opts.target, info.path,
          generatePackageHtml(`${package_name} package`, info.xmir_htmls, cssLink(info.path, css)));
      }
      const packages = path.join(output, 'packages.html');
      safeWriteFile(
        opts.target, packages, generatePackageHtml('overall package', all_xmir_htmls, cssLink(packages, css))
      );
      const summary = path.join(output, 'summary.xml');
      const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<eodoc packages="${packages_info.size}" objects="${xmirs.length}">`
      ];
      for (const name of root_names) {
        lines.push(`  <object name="${xmlEscape(name)}"/>`);
      }
      for (const [pkg, info] of packages_info) {
        lines.push(`  <package name="${xmlEscape(pkg)}">`);
        for (const obj of info.names) {
          lines.push(`    <object name="${xmlEscape(obj)}"/>`);
        }
        lines.push('  </package>');
      }
      lines.push('</eodoc>');
      safeWriteFile(opts.target, summary, lines.join('\n'));
      removeStaleHtml(opts.target, output, new Set([
        ...object_pages.values(), ...package_pages.values(), packages
      ]));
      const located = tracked.print(`Summary XML generated at ${path.relative(process.cwd(), summary)}`);
      tracked.print(`Documentation generation completed in the ${output} directory`);
      return located;
    } catch (error) {
      console.error('Error generating documentation:', error);
      throw error;
    }
  });
};

module.exports.createXmirHtmlBlock = createXmirHtmlBlock;
module.exports.htmlName = htmlName;
