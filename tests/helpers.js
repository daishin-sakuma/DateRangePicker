const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const fileUrl = (...parts) => pathToFileURL(path.join(ROOT, ...parts)).href;

// A bare page with the picker's two files, an empty #root to mount on, and a field after it to Tab to.
// In the page: mount(options) creates `picker`, `calls` collects what onChange received,
// day(n) is the n-th of January 2026, and selected() is the range as ['YYYY-MM-DD', 'YYYY-MM-DD'].
async function setup(page, { width = 1000, html = '<div id="root"></div><input id="after">' } = {}) {
  await page.setViewportSize({ width, height: 900 });
  // "Today" decides which month an empty picker opens on.
  await page.clock.setFixedTime(new Date('2026-01-15T03:00:00Z'));
  await page.setContent(`<!DOCTYPE html><html lang="en"><body>${html}</body></html>`);
  await page.addStyleTag({ path: path.join(ROOT, 'date-range-picker.css') });
  await page.addScriptTag({ path: path.join(ROOT, 'date-range-picker.js') });
  await page.evaluate(() => {
    window.day = (n, month = 0, year = 2026) => new Date(year, month, n);
    window.key = (d) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    window.calls = [];
    window.mount = (options = {}, root = document.getElementById('root')) => {
      window.picker = createDateRangePicker(root, { onChange: (range) => calls.push(range), ...options });
    };
    window.selected = () => Object.values(picker.getRange()).map(key);
    window.focused = () => document.activeElement.dataset.date ?? document.activeElement.className ?? document.activeElement.tagName;
  });
}

const trigger = (page) => page.locator('.picker__trigger');
const value = (page) => page.locator('.picker__value');
const cell = (page, date) => page.locator(`.day[data-date="${date}"]`);
const jan = (page, n) => cell(page, `2026-01-${String(n).padStart(2, '0')}`);
const expanded = (page) => trigger(page).getAttribute('aria-expanded');

// Safari moves focus to buttons with Option+Tab; plain Tab only visits text fields.
const tab = (page, browserName, { back = false } = {}) =>
  page.keyboard.press(`${browserName === 'webkit' ? 'Alt+' : ''}${back ? 'Shift+' : ''}Tab`);

module.exports = { ROOT, fileUrl, setup, trigger, value, cell, jan, expanded, tab };
