'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadMarkdownLite() {
  const filePath = path.join(__dirname, '..', 'renderer', 'scripts', 'markdown-lite.js');
  const code = fs.readFileSync(filePath, 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window.ExposedMarkdown;
}

const { render, escapeHtml } = loadMarkdownLite();

test('escapeHtml escapes ampersand', () => {
  assert.equal(escapeHtml('a & b'), 'a &amp; b');
});

test('escapeHtml escapes angle brackets', () => {
  assert.equal(escapeHtml('<script>'), '&lt;script&gt;');
});

test('escapeHtml escapes quotes', () => {
  assert.equal(escapeHtml('"hello"'), '&quot;hello&quot;');
  assert.equal(escapeHtml("it's"), 'it&#39;s');
});

test('escapeHtml handles null/undefined', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

test('render returns empty string for falsy input', () => {
  assert.equal(render(''), '');
  assert.equal(render(null), '');
  assert.equal(render(undefined), '');
});

test('render converts markdown headers to h3/h4/h5', () => {
  const html = render('# Title\n## Sub\n### Deep');
  assert.ok(html.includes('<h3>Title</h3>'));
  assert.ok(html.includes('<h4>Sub</h4>'));
  assert.ok(html.includes('<h5>Deep</h5>'));
});

test('render converts bold text', () => {
  const html = render('This is **bold** text');
  assert.ok(html.includes('<strong>bold</strong>'));
});

test('render converts unordered lists', () => {
  const html = render('- item 1\n- item 2');
  assert.ok(html.includes('<ul>'));
  assert.ok(html.includes('<li>item 1</li>'));
  assert.ok(html.includes('<li>item 2</li>'));
  assert.ok(html.includes('</ul>'));
});

test('render converts ordered lists', () => {
  const html = render('1. first\n2. second');
  assert.ok(html.includes('<ol>'));
  assert.ok(html.includes('<li>first</li>'));
  assert.ok(html.includes('<li>second</li>'));
  assert.ok(html.includes('</ol>'));
});

test('render converts horizontal rule', () => {
  const html = render('before\n---\nafter');
  assert.ok(html.includes('<hr/>'));
});

test('render wraps paragraphs in p tags', () => {
  const html = render('Hello world');
  assert.ok(html.includes('<p>Hello world</p>'));
});

test('render handles progress bar lines as pre blocks', () => {
  const html = render('████░░░░ 50%');
  assert.ok(html.includes('<pre'));
  assert.ok(html.includes('md-progress'));
});

test('render escapes HTML in content', () => {
  const html = render('<script>alert(1)</script>');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('render handles mixed content', () => {
  const md = '# Title\n\nSome **bold** text.\n\n- item 1\n- item 2\n\n---\n\nEnd.';
  const html = render(md);
  assert.ok(html.includes('<h3>'));
  assert.ok(html.includes('<strong>'));
  assert.ok(html.includes('<ul>'));
  assert.ok(html.includes('<hr/>'));
});

test('render closes list when followed by non-list line', () => {
  const html = render('- item\nparagraph');
  assert.ok(html.includes('</ul>'));
  assert.ok(html.includes('<p>paragraph</p>'));
});

test('render handles CRLF line endings', () => {
  const html = render('line1\r\nline2');
  assert.ok(html.includes('line1'));
  assert.ok(html.includes('line2'));
});
