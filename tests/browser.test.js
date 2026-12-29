'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

const root = path.join(__dirname, '..');
const port = 8765;
const base = 'http://127.0.0.1:' + port;
let server;
let browser;

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function ready(page, url) {
  await page.goto(base + url, { waitUntil: 'networkidle0' });
}

before(async () => {
  server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(base + '/');
      if (res.ok) break;
    } catch (e) { await wait(100); }
  }
  browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu']
  });
});

after(async () => {
  if (browser) await browser.close();
  if (server) server.kill();
});

describe('quarterly tax calculator UI', () => {
  it('shows the 2027 demo quarterly payment on desktop', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await ready(page, '/locum-quarterly-tax-calculator.html');
    await page.waitForSelector('#big');
    assert.equal(await page.$eval('#big', (el) => el.textContent), '$6,366.20');
    assert.match(await page.$eval('#due-dates', (el) => el.textContent), /January 18, 2028/);
    assert.match(await page.$eval('#due-dates', (el) => el.textContent), /derived/);
    await page.close();
  });

  it('updates when W-2 wages use the full 2026 wage base, on a mobile viewport', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await ready(page, '/locum-quarterly-tax-calculator.html');
    await page.click('input[name="year"][value="2026"]');
    await page.click('input[name="incomeMode"][value="gross"]');
    await page.$eval('#gross', (el) => { el.value = '100000'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.$eval('#expenses', (el) => { el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.$eval('#w2Wages', (el) => { el.value = '184500'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction(() => document.querySelector('#wage-note').textContent.includes('limited'));
    const ss = await page.$$eval('#breakdown div', (rows) => rows.map((r) => r.textContent).find((t) => t.includes('Social Security part')));
    assert.match(ss, /\$0\.00/);
    await page.close();
  });

  it('shows a field error for expenses above gross', async () => {
    const page = await browser.newPage();
    await ready(page, '/locum-quarterly-tax-calculator.html');
    await page.click('input[name="incomeMode"][value="gross"]');
    await page.$eval('#gross', (el) => { el.value = '100'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.$eval('#expenses', (el) => { el.value = '200'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction(() => document.querySelector('#expenses-err').textContent.length > 0);
    assert.equal(await page.$eval('#big', (el) => el.textContent), '—');
    await page.close();
  });
});

describe('NP and PA calculator UI', () => {
  it('shows the nurse practitioner default hourly rate', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await ready(page, '/1099-vs-w2-np-pa-calculator.html');
    await page.waitForFunction(() => document.querySelector('#big').textContent.includes('/hr'));
    assert.equal(await page.$eval('#big', (el) => el.textContent), '$81.78/hr');
    await page.close();
  });

  it('switches to physician assistant defaults and the 2027 wage base', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await ready(page, '/1099-vs-w2-np-pa-calculator.html');
    await page.click('input[name="role"][value="pa"]');
    await page.waitForFunction(() => document.querySelector('#salary').value === '133260');
    assert.equal(await page.$eval('#big', (el) => el.textContent), '$84.44/hr');
    await page.click('input[name="year"][value="2027"]');
    await page.waitForFunction(() => document.querySelector('#year-note').textContent.includes('$192,300.00') || document.querySelector('#year-note').textContent.includes('192,300'));
    assert.match(await page.content(), /physician assistant/i);
    assert.match(await page.content(), /nurse practitioner/i);
    await page.close();
  });

  it('runs the reverse mode from a 1099 rate', async () => {
    const page = await browser.newPage();
    await ready(page, '/1099-vs-w2-np-pa-calculator.html');
    await page.click('input[name="mode"][value="1099"]');
    await page.waitForFunction(() => document.querySelector('#big-label').textContent.includes('W-2 salary'));
    const salary = await page.$eval('#big', (el) => el.textContent);
    assert.match(salary, /^\$/);
    await page.close();
  });
});

describe('timesheet builder UI', () => {
  it('fills the sample sheet, counts overnight hours, and keeps the page hours-only', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(base + '/locum-timesheet-builder.html', { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('#sample-btn');
    await page.waitForFunction(() => document.querySelector('#t-total').textContent === '84.50');
    assert.equal(await page.$eval('#t-call', (el) => el.textContent), '7.25');
    const overnight = await page.$$eval('[data-detail]', (els) => els.some((el) => el.textContent.includes('Overnight')));
    assert.equal(overnight, true);
    const body = await page.$eval('main', (el) => el.innerText);
    assert.equal(/\$\d/.test(body), false);
    await page.close();
  });

  it('downloads a CSV with hours and no rates, on mobile', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: '/tmp' });
    await page.goto(base + '/locum-timesheet-builder.html', { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('#sample-btn');
    await page.waitForFunction(() => document.querySelector('#t-total').textContent === '84.50');
    const downloadPath = '/tmp/locum-timesheet.csv';
    try { require('fs').unlinkSync(downloadPath); } catch (e) { /* first run */ }
    await page.click('#csv-btn');
    const started = Date.now();
    while (!require('fs').existsSync(downloadPath) && Date.now() - started < 5000) await new Promise((r) => setTimeout(r, 100));
    const csv = require('fs').readFileSync(downloadPath, 'utf8');
    assert.match(csv, /Total hours,84\.50/);
    assert.match(csv, /hours only/i);
    assert.equal(/\$|Rate|Amount/.test(csv), false);
    assert.match(await page.$eval('#print-sheet', (el) => el.innerText), /Hours only/);
    await page.close();
  });

  it('flags a break that is not shorter than the shift', async () => {
    const page = await browser.newPage();
    await page.goto(base + '/locum-timesheet-builder.html', { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await page.$eval('#d0', (el) => { el.value = '2026-11-16'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.$eval('#s0', (el) => { el.value = '07:00'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.$eval('#e0', (el) => { el.value = '08:00'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.$eval('#b0', (el) => { el.value = '60'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction(() => document.querySelector('#ts-status').textContent.includes('Fix the shift'));
    await page.close();
  });
});

describe('site chrome', () => {
  it('links the new tools from the homepage on desktop and mobile', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await ready(page, '/');
    for (const href of ['locum-quarterly-tax-calculator.html', '1099-vs-w2-np-pa-calculator.html', 'locum-timesheet-builder.html']) {
      assert.ok(await page.$('a[href="' + href + '"]'), href);
    }
    await page.setViewport({ width: 390, height: 844 });
    await ready(page, '/');
    assert.ok(await page.$('footer a[href="locum-timesheet-builder.html"]'));
    await page.close();
  });
});

describe('App Store conversion', () => {
  it('shows the pricing App Store badge on desktop and mobile', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await ready(page, '/');
    const desktop = await page.$eval('#pricing a.badge', (el) => ({
      href: el.href,
      location: el.getAttribute('data-link-location'),
      visible: !!(el.offsetWidth && el.offsetHeight)
    }));
    assert.match(desktop.href, /pt=129455149/);
    assert.match(desktop.href, /ct=pricing/);
    assert.equal(desktop.location, 'pricing');
    assert.equal(desktop.visible, true);
    await page.setViewport({ width: 390, height: 844 });
    await ready(page, '/#pricing');
    const mobileVisible = await page.$eval('#pricing a.badge', (el) => !!(el.offsetWidth && el.offsetHeight));
    assert.equal(mobileVisible, true);
    await page.close();
  });

  it('shows the support App Store badge on desktop and mobile', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await ready(page, '/support.html');
    const desktop = await page.$eval('a.badge[data-link-location="support"]', (el) => ({
      href: el.href,
      visible: !!(el.offsetWidth && el.offsetHeight)
    }));
    assert.match(desktop.href, /pt=129455149/);
    assert.match(desktop.href, /ct=support/);
    assert.equal(desktop.visible, true);
    await page.setViewport({ width: 390, height: 844 });
    await ready(page, '/support.html');
    const mobileVisible = await page.$eval('a.badge[data-link-location="support"]', (el) => !!(el.offsetWidth && el.offsetHeight));
    assert.equal(mobileVisible, true);
    await page.close();
  });

  it('records app_store_click with beacon transport and keeps the link navigable', async () => {
    const page = await browser.newPage();
    await ready(page, '/');
    const result = await page.evaluate(() => {
      const link = document.querySelector('#pricing a.badge');
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
      link.dispatchEvent(event);
      const tracked = (window.dataLayer || []).map((entry) => Array.from(entry)).find((entry) => entry[0] === 'event' && entry[1] === 'app_store_click');
      return {
        defaultPrevented: event.defaultPrevented,
        tracked
      };
    });
    assert.equal(result.defaultPrevented, false);
    assert.ok(result.tracked, 'missing app_store_click event');
    assert.equal(result.tracked[2].link_location, 'pricing');
    assert.equal(result.tracked[2].page_path, '/');
    assert.equal(result.tracked[2].transport_type, 'beacon');
    await page.close();
  });
});
