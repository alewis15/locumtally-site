'use strict';

const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
const errors = [];

function fail(msg) { errors.push(msg); }

for (const file of pages) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  if (!/^<!doctype html>/i.test(html.trim())) fail(file + ': missing doctype');
  if (!/<html lang="en">/.test(html)) fail(file + ': missing lang');
  if ((html.match(/<html/g) || []).length !== 1) fail(file + ': html tag count');
  if (!html.includes('</html>')) fail(file + ': unclosed html');
  const canon = html.match(/<link rel="canonical" href="([^"]+)">/);
  if (!canon) {
    if (file !== '404.html') fail(file + ': missing canonical');
  } else {
    const expected = file === 'index.html' ? 'https://locumtally.app/' : 'https://locumtally.app/' + file;
    if (canon[1] !== expected) fail(file + ': canonical is ' + canon[1]);
  }
  if (!html.includes('app-id=6818014743')) fail(file + ': missing Smart App Banner');
  if (/href="index\.html"/.test(html)) fail(file + ': links to index.html');
  if (/\bAaron\b|\bIndiana\b|lewis@|@gmail\.com/i.test(html)) fail(file + ': personal info');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!blocks.length && file !== '404.html') fail(file + ': missing JSON-LD');
  for (const b of blocks) {
    try { JSON.parse(b[1]); } catch (e) { fail(file + ': JSON-LD parse error: ' + e.message); }
  }
  const hrefs = [...html.matchAll(/\shref="([^"]+)"/g)].map((m) => m[1]);
  for (const href of hrefs) {
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    const clean = href.split('#')[0].split('?')[0];
    if (!clean || clean === '/') continue;
    const target = path.join(root, clean);
    if (!fs.existsSync(target)) fail(file + ': broken link ' + href);
  }
}

const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
for (const page of ['locum-quarterly-tax-calculator.html', '1099-vs-w2-np-pa-calculator.html', 'locum-timesheet-builder.html']) {
  if (!sitemap.includes('https://locumtally.app/' + page)) fail('sitemap missing ' + page);
  const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  if (!home.includes('href="' + page + '"')) fail('homepage missing ' + page);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('Validated ' + pages.length + ' HTML pages, JSON-LD, canonicals, internal links, sitemap and homepage links.');
