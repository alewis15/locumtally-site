'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
const PROVIDER_TOKEN = '129455149';

function decode(href) {
  return href.replace(/&amp;/g, '&');
}

function storeAnchors(html) {
  return [...html.matchAll(/<a\b[^>]*href="(https:\/\/apps\.apple\.com\/[^"]+)"[^>]*>/g)].map((match) => ({
    tag: match[0],
    href: decode(match[1])
  }));
}

describe('App Store conversion wiring', () => {
  it('loads the shared click tracker and GA4 tag on every page', () => {
    for (const file of pages) {
      const html = fs.readFileSync(path.join(root, file), 'utf8');
      assert.match(html, /gtag\/js\?id=G-7E7NKGNHN5/, file + ' missing GA4');
      assert.match(html, /js\/app-store-clicks\.js/, file + ' missing click tracker');
    }
  });

  it('puts provider and campaign tokens on every App Store link', () => {
    let count = 0;
    for (const file of pages) {
      const html = fs.readFileSync(path.join(root, file), 'utf8');
      for (const link of storeAnchors(html)) {
        count += 1;
        const url = new URL(link.href);
        assert.equal(url.searchParams.get('pt'), PROVIDER_TOKEN, file + ' ' + link.href);
        const ct = url.searchParams.get('ct');
        assert.ok(ct, file + ' missing ct on ' + link.href);
        assert.ok(ct.length <= 30, file + ' ct too long: ' + ct);
        assert.equal(url.searchParams.get('mt'), '8', file + ' ' + link.href);
        assert.match(link.tag, /\sdata-link-location="[^"]+"/, file + ' missing data-link-location');
      }
    }
    assert.ok(count >= 90, 'expected App Store links across the site, found ' + count);
  });

  it('adds campaign tokens and app-argument to every Smart App Banner', () => {
    const seen = new Set();
    for (const file of pages) {
      const html = fs.readFileSync(path.join(root, file), 'utf8');
      const banner = html.match(/<meta name="apple-itunes-app" content="([^"]+)">/);
      assert.ok(banner, file + ' missing Smart App Banner');
      const content = decode(banner[1]);
      assert.match(content, /app-id=6818014743/);
      assert.match(content, /affiliate-data=pt=129455149&ct=banner-[a-z0-9-]+/);
      assert.match(content, /app-argument=https:\/\/locumtally\.app\//);
      const ct = content.match(/ct=([^,]+)/)[1];
      assert.equal(seen.has(ct), false, 'duplicate banner campaign token ' + ct);
      seen.add(ct);
    }
  });

  it('adds App Store badges to homepage pricing and the support page', () => {
    const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const pricing = home.match(/<section id="pricing">[\s\S]*?<\/section>/)[0];
    assert.match(pricing, /ct=pricing/);
    assert.match(pricing, /data-link-location="pricing"/);
    assert.match(pricing, /img\/app-store-badge\.svg/);
    const support = fs.readFileSync(path.join(root, 'support.html'), 'utf8');
    assert.match(support, /ct=support/);
    assert.match(support, /data-link-location="support"/);
    assert.match(support, /img\/app-store-badge\.svg/);
  });

  it('sends app_store_click with beacon transport from the shared script', () => {
    const src = fs.readFileSync(path.join(root, 'js/app-store-clicks.js'), 'utf8');
    assert.match(src, /app_store_click/);
    assert.match(src, /link_location/);
    assert.match(src, /page_path/);
    assert.match(src, /transport_type:\s*'beacon'/);
    assert.match(src, /addEventListener\('click'/);
    assert.equal(src.includes('preventDefault'), false);
  });
});
