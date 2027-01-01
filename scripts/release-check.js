// Checks that everything a release repeats in several places agrees with the code:
// the version number, the CDN examples and their integrity values, and the option and method tables.
//
//   node scripts/release-check.js           Reports what is out of step; exits with 1 if anything is.
//   node scripts/release-check.js --write   Rewrites the version and the integrity values first.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const { name, version, files } = JSON.parse(read('package.json'));
const { defaults } = require('../date-range-picker.js');

const PAGES = ['index.html', 'ja/index.html'];
const DOCS = ['README.md', ...PAGES];
const METHODS = ['open()', 'close()', 'getRange()', 'setOptions(options)', 'destroy()'];

const integrity = (file) => `sha384-${crypto.createHash('sha384').update(fs.readFileSync(path.join(ROOT, file))).digest('base64')}`;
const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A default value as the documentation writes it.
const toSource = (value) => {
  if (typeof value === 'function') return '() => {}';
  if (typeof value === 'string') return `'${value}'`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).map(([key, entry]) => `${key}: ${toSource(entry)}`);
    return entries.length ? `{ ${entries.join(', ')} }` : '{}';
  }
  return String(value);
};

// <link href="…@1.8.0/date-range-picker.css" integrity="sha384-…">, in HTML or escaped inside a code example.
const CDN = new RegExp(`(cdn\\.jsdelivr\\.net/npm/${name}@)([^/]+)(/(date-range-picker\\.(?:js|css))")(?: integrity="([^"]*)")?`, 'g');

if (process.argv.includes('--write')) {
  for (const file of DOCS) {
    const before = read(file);
    const after = before
      .replace(CDN, (match, start, oldVersion, end, asset) => `${start}${version}${end} integrity="${integrity(asset)}"`)
      .replace(/("@type": "SoftwareSourceCode",[^]*?"version": ")[^"]*(")/, `$1${version}$2`);
    if (after !== before) {
      fs.writeFileSync(path.join(ROOT, file), after);
      console.log(`updated ${file}`);
    }
  }
}

const problems = [];
const expect = (condition, message) => condition || problems.push(message);

for (const file of files) expect(fs.existsSync(path.join(ROOT, file)), `package.json lists ${file}, which does not exist`);

for (const file of DOCS) {
  const text = read(file);
  const isPage = file.endsWith('.html');

  const examples = [...text.matchAll(CDN)];
  expect(examples.length === 2, `${file}: expected 2 CDN examples, found ${examples.length}`);
  for (const [match, , usedVersion, , asset, usedIntegrity] of examples) {
    expect(usedVersion === version, `${file}: ${asset} is loaded at ${usedVersion}, but package.json says ${version}`);
    expect(usedIntegrity === integrity(asset), `${file}: the integrity value for ${asset} does not match the file`);
    const tag = text.slice(text.indexOf(match), text.indexOf(isPage ? '&gt;' : '>', text.indexOf(match)));
    expect(tag.includes('crossorigin="anonymous"'), `${file}: the ${asset} example needs crossorigin="anonymous"`);
  }

  for (const [key, value] of Object.entries(defaults)) {
    const source = toSource(value);
    const row = isPage
      ? `<td><code>${key}</code></td><td><code>${escapeHtml(source)}</code></td>`
      : `| \`${key}\` | \`${source}\` |`;
    expect(text.includes(row), `${file}: the options table needs ${key} with the default ${source}`);
  }

  for (const method of METHODS) {
    const row = isPage ? `<td><code>${method}</code></td>` : `| \`${method}\` |`;
    expect(text.includes(row), `${file}: the methods table needs ${method}`);
  }
}

for (const file of PAGES) {
  const listed = read(file).match(/"@type": "SoftwareSourceCode",[^]*?"version": "([^"]*)"/)?.[1];
  expect(listed === version, `${file}: the structured data says version ${listed}, but package.json says ${version}`);
}

// The two pages document the same code: every example on one is on the other, apart from the lines that set the language.
const examples = (file) =>
  [...read(file).matchAll(/<pre class="code"><code>([^]*?)<\/code><\/pre>/g)].map((match) => match[1].replace(/^\s*locale: 'ja',\n/m, ''));
const [english, japanese] = PAGES.map(examples);
expect(english.length === japanese.length, `the pages have ${english.length} and ${japanese.length} code examples`);
english.forEach((example, i) => expect(example === japanese[i], `code example ${i + 1} differs between ${PAGES.join(' and ')}`));

const types = read('date-range-picker.d.ts');
for (const key of Object.keys(defaults)) expect(new RegExp(`^    ${key}\\?:`, 'm').test(types), `date-range-picker.d.ts: Options needs ${key}`);
for (const method of METHODS) expect(types.includes(`    ${method.replace(/\(.*/, '(')}`), `date-range-picker.d.ts: Picker needs ${method}`);

if (problems.length) {
  console.error(problems.map((problem) => `✗ ${problem}`).join('\n'));
  console.error('\nRun "npm run release:sync" to rewrite the version and the integrity values.');
  process.exitCode = 1;
} else {
  console.log(`✓ ${name} ${version}: the version, CDN examples, integrity values and tables agree`);
}
