'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../shared.js');
const sec = globalThis.ImageDownloadSecurity;

test('URL validation allows web/data and same-origin blob only', () => {
  assert.equal(sec.validateImageUrl('https://example.com/a.png', 'https://page.test/'), 'https://example.com/a.png');
  assert.equal(sec.validateImageUrl('http://example.com/a.png', 'https://page.test/').startsWith('http:'), true);
  assert.equal(sec.validateImageUrl('javascript:alert(1)', 'https://page.test/'), null);
  assert.equal(sec.validateImageUrl('file:///etc/passwd', 'https://page.test/'), null);
  assert.equal(sec.validateImageUrl('data:text/html,hi', 'https://page.test/'), null);
  assert.equal(sec.validateImageUrl('blob:https://evil.test/id', 'https://page.test/'), null);
  assert.equal(sec.validateImageUrl('blob:https://page.test/id', 'https://page.test/'), 'blob:https://page.test/id');
});

test('filename sanitization blocks traversal, reserved names and double executable extensions', () => {
  assert.equal(sec.safeFilename('../../etc/passwd', 'PNG'), 'passwd.png');
  assert.equal(sec.safeFilename('CON.png', 'PNG'), 'image.png');
  assert.equal(sec.safeFilename('imagem.png.exe', 'PNG'), 'imagem.png');
  assert.equal(sec.safeFilename('a<>:"|?*.jpg', 'JPEG'), 'a_______.jpg');
  assert.equal(sec.safeFilename('fine', 'HTML'), null);
});

test('magic byte detection recognizes supported types and rejects disguised HTML', () => {
  assert.equal(sec.detectImageType(Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])), 'PNG');
  assert.equal(sec.detectImageType(new TextEncoder().encode('<!doctype html><html>not png')), null);
  assert.equal(sec.detectImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'SVG');
});

test('message schema rejects extra, missing and oversized fields', () => {
  const pageUrl = 'https://example.test/page';
  assert.equal(sec.validateMessage({ type: 'VALIDATE_DOWNLOAD', url: 'https://example.test/a.png', pageUrl }), true);
  assert.equal(sec.validateMessage({ type: 'VALIDATE_DOWNLOAD', url: 'https://x', pageUrl, extra: true }), false);
  assert.equal(sec.validateMessage({ type: 'VALIDATE_DOWNLOAD', url: 'https://x', pageUrl: 'javascript:alert(1)' }), false);
  assert.equal(sec.validateMessage({ type: 'VALIDATE_DOWNLOAD', url: 'a'.repeat(8193), pageUrl }), false);
});
