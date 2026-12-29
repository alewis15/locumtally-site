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
  if (!html.includes('G-7E7NKGNHN5')) fail(file + ': missing GA4 measurement ID');
  if (!html.includes('js/app-store-clicks.js')) fail(file + ': missing App Store click tracking script');
  const banner = html.match(/<meta name="apple-itunes-app" content="([^"]+)">/);
  if (!banner) fail(file + ': missing Smart App Banner meta');
  else {
    const content = banner[1].replace(/&amp;/g, '&');
    if (!/affiliate-data=pt=129455149&ct=banner-[a-z0-9-]+/.test(content)) fail(file + ': Smart App Banner missing campaign tokens');
    if (!/app-argument=https:\/\/locumtally\.app\//.test(content)) fail(file + ': Smart App Banner missing app-argument');
    const bannerCt = (content.match(/ct=([^,]+)/) || [])[1] || '';
    if (bannerCt.length > 30) fail(file + ': Smart App Banner campaign token longer than 30 characters');
  }
  const storeLinks = [...html.matchAll(/<a\b[^>]*href="(https:\/\/apps\.apple\.com\/[^"]+)"[^>]*>/g)];
  for (const match of storeLinks) {
    const tag = match[0];
    const href = match[1].replace(/&amp;/g, '&');
    let url;
    try { url = new URL(href); } catch (e) { fail(file + ': invalid App Store URL ' + href); continue; }
    if (url.searchParams.get('pt') !== '129455149') fail(file + ': App Store link missing provider token ' + href);
    const ct = url.searchParams.get('ct') || '';
    if (!ct) fail(file + ': App Store link missing campaign token ' + href);
    if (ct.length > 30) fail(file + ': App Store campaign token longer than 30 characters: ' + ct);
    if (url.searchParams.get('mt') !== '8') fail(file + ': App Store link missing mt=8 ' + href);
    if (!/\sdata-link-location="[^"]+"/.test(tag)) fail(file + ': App Store link missing data-link-location ' + href);
  }
  const assetRefs = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of assetRefs) {
    if (/^(https?:|mailto:|#)/.test(ref)) continue;
    const clean = ref.split('#')[0].split('?')[0];
    if (!clean || clean === '/') continue;
    if (!/\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2|json|xml|txt|pdf|csv|xlsx|docx)$/i.test(clean) && !clean.includes('/')) continue;
    const target = path.join(root, clean);
    if (!fs.existsSync(target)) fail(file + ': missing asset ' + ref);
  }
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

const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (!home.includes('ct=pricing')) fail('homepage pricing section missing App Store campaign link');
if (!/#pricing[\s\S]*Download on the App Store/.test(home)) fail('homepage pricing section missing App Store badge');
const support = fs.readFileSync(path.join(root, 'support.html'), 'utf8');
if (!support.includes('ct=support')) fail('support page missing App Store campaign link');
if (!support.includes('Download on the App Store')) fail('support page missing App Store badge');
const privacy = fs.readFileSync(path.join(root, 'privacy.html'), 'utf8');
if (!privacy.includes('This website uses Google Analytics 4 (GA4)')) fail('privacy.html website analytics disclosure changed');
if (!privacy.includes('The app doesn\'t collect any data.')) fail('privacy.html app privacy summary changed');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('Validated ' + pages.length + ' HTML pages, JSON-LD, canonicals, internal links, assets, App Store tokens, sitemap and homepage links.');
