const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ROOT, setup, trigger, value, cell, jan, expanded } = require('./helpers');

const titles = (page) => page.locator('.month__title').allTextContents();

test.describe('invalid options', () => {
  const invalid = [
    ['a locale Intl does not accept', '{ locale: "bad_tag" }', 'RangeError'],
    ['a locale that is not a string', '{ locale: 5 }', 'TypeError'],
    ['months other than 1 or 2', '{ months: 3 }', 'TypeError'],
    ['months as a huge number', '{ months: 1e9 }', 'TypeError'],
    ['months as a string', '{ months: "2" }', 'TypeError'],
    ['weekStartsOn other than 0 or 1', '{ weekStartsOn: 2 }', 'TypeError'],
    ['a negative radius', '{ radius: -1 }', 'TypeError'],
    ['a radius that is not a number', '{ radius: NaN }', 'TypeError'],
    ['an unknown theme', '{ theme: "blue" }', 'TypeError'],
    ['an accent color that is not a string', '{ accentColor: 5 }', 'TypeError'],
    ['labels that are not an object', '{ labels: null }', 'TypeError'],
    ['onChange that is not a function', '{ onChange: "save" }', 'TypeError'],
    ['a range that is not an object', '{ range: "2026-01-03" }', 'TypeError'],
    ['an invalid date', '{ range: { start: new Date(NaN), end: null } }', 'TypeError'],
    ['a date given as a string', '{ range: { start: "2026-01-03", end: null } }', 'TypeError'],
    ['a year before 1000', '{ range: { start: new Date(999, 11, 31), end: null } }', 'RangeError'],
    ['a year after 9999', '{ range: { start: null, end: new Date(10000, 0, 1) } }', 'RangeError'],
    ['options that are not an object', '"months"', 'TypeError']
  ];

  for (const [name, options, errorName] of invalid) {
    test(`creating with ${name} throws and leaves the page untouched`, async ({ page }) => {
      await setup(page, { html: '<div id="root" lang="fr" style="--accent: red"><b>original</b></div>' });
      const result = await page.evaluate((source) => {
        const root = document.getElementById('root');
        const before = root.outerHTML;
        const events = [];
        const add = document.addEventListener;
        document.addEventListener = (type) => events.push(type);
        try {
          createDateRangePicker(root, new Function(`return ${source}`)());
          return 'no error';
        } catch (error) {
          return { name: error.name, events, untouched: root.outerHTML === before };
        } finally {
          document.addEventListener = add;
        }
      }, options);
      expect(result).toEqual({ name: errorName, events: [], untouched: true });
    });

    test(`setOptions with ${name} throws and changes nothing`, async ({ page }) => {
      await setup(page);
      const result = await page.evaluate((source) => {
        mount({ range: { start: day(3), end: day(8) } });
        picker.open();
        const root = document.getElementById('root');
        const before = root.outerHTML;
        const bad = new Function(`return ${source}`)();
        try {
          // Valid changes alongside the bad one must not get through either.
          picker.setOptions(typeof bad === 'object' ? { months: 1, theme: 'dark', autoClose: true, ...bad } : bad);
          return 'no error';
        } catch (error) {
          return { name: error.name, untouched: root.outerHTML === before, range: selected() };
        }
      }, options);
      expect(result).toEqual({ name: errorName, untouched: true, range: ['2026-01-03', '2026-01-08'] });
    });
  }

  test('the first argument must be an element', async ({ page }) => {
    await setup(page);
    const names = await page.evaluate(() =>
      [null, undefined, '#root', document].map((target) => {
        try {
          createDateRangePicker(target);
          return 'no error';
        } catch (error) {
          return error.name;
        }
      })
    );
    expect(names).toEqual(['TypeError', 'TypeError', 'TypeError', 'TypeError']);
  });

  test('an accent color that is not a color falls back to the default', async ({ page }) => {
    await setup(page);
    const accents = await page.evaluate(() => {
      const root = document.getElementById('root');
      const accent = () => root.style.getPropertyValue('--accent');
      const out = [];
      mount({ accentColor: '#2563eb' });
      out.push(accent());
      for (const color of ['red; background: url(https://example.com)', 'not-a-color', '', null, 'rebeccapurple']) {
        picker.setOptions({ accentColor: color });
        out.push(accent());
      }
      return out;
    });
    expect(accents).toEqual(['#2563eb', '', '', '', '', 'rebeccapurple']);
  });
});

test.describe('options', () => {
  test('no options, empty options and null all use the defaults', async ({ page }) => {
    await setup(page);
    for (const args of ['', ', {}', ', undefined', ', null']) {
      await page.evaluate(`window.picker = createDateRangePicker(document.getElementById('root')${args})`);
      await expect(value(page)).toHaveText('Select date range');
      await expect(page.locator('.month')).toHaveCount(2);
      expect(await page.evaluate('picker.getRange()')).toEqual({ start: null, end: null });
    }
  });

  test('an option set to undefined keeps its current value', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ months: 1, locale: "ja" }); picker.setOptions({ months: undefined, locale: undefined, range: undefined });');
    await expect(page.locator('.month')).toHaveCount(1);
    await expect(value(page)).toHaveText('日付範囲を選択');
  });

  test('setOptions with no argument changes nothing', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ months: 1, range: { start: day(3), end: day(8) } }); picker.setOptions(); picker.setOptions({});');
    await expect(page.locator('.month')).toHaveCount(1);
    await expect(value(page)).toHaveText('Jan 3 – 8, 2026');
  });

  for (const months of [1, 2]) {
    test(`shows ${months} month(s) with one pair of month buttons`, async ({ page }) => {
      await setup(page);
      await page.evaluate(`mount({ months: ${months}, range: { start: day(3), end: day(8) } }); picker.open();`);
      await expect(page.locator('.month')).toHaveCount(months);
      await expect(page.locator('.picker__nav')).toHaveCount(2);
      await page.locator('.picker__nav[data-step="1"]').click();
      expect(await titles(page)).toEqual(['February 2026', 'March 2026'].slice(0, months));
      await page.locator('.picker__nav[data-step="-1"]').click();
      await page.locator('.picker__nav[data-step="-1"]').click();
      expect(await titles(page)).toEqual(['December 2025', 'January 2026'].slice(0, months));
    });
  }

  for (const [weekStartsOn, names, firstOffset] of [[0, 'SuMoTuWeThFrSa', 4], [1, 'MoTuWeThFrSaSu', 3]]) {
    test(`weeks starting on ${weekStartsOn ? 'Monday' : 'Sunday'}`, async ({ page }) => {
      await setup(page);
      await page.evaluate(`mount({ weekStartsOn: ${weekStartsOn}, range: { start: day(1), end: null } }); picker.open();`);
      await expect(page.locator('.month__weekdays').first()).toHaveText(names);
      // January 1, 2026 is a Thursday.
      const offset = await page.locator('.month__days').first().evaluate((days) => [...days.children].findIndex((d) => d.dataset.date));
      expect(offset).toBe(firstOffset);
    });
  }

  test('every month has each of its days once, in order', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ months: 1, range: { start: day(1, 0, 2024), end: null } }); picker.open();');
    for (let month = 0; month < 26; month++) {
      const problems = await page.evaluate(() => {
        const dates = [...document.querySelectorAll('.day[data-date]')].map((d) => d.dataset.date);
        const [year, monthNumber] = dates[0].split('-').map(Number);
        const length = new Date(year, monthNumber, 0).getDate();
        const expected = Array.from({ length }, (_, i) => `${dates[0].slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
        return JSON.stringify(dates) === JSON.stringify(expected) ? null : dates;
      });
      expect(problems).toBeNull();
      await page.locator('.picker__nav[data-step="1"]').click();
    }
    // 2024 is a leap year.
    await page.evaluate('picker.setOptions({ range: { start: day(1, 1, 2024), end: null } })');
    await expect(cell(page, '2024-02-29')).toBeVisible();
  });

  test('the first and last supported years work', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ range: { start: day(1, 0, 1000), end: day(31, 11, 9999) } }); picker.open();');
    expect(await page.evaluate('selected()')).toEqual(['1000-01-01', '9999-12-31']);
    expect(await titles(page)).toEqual(['January 1000', 'February 1000']);
    await expect(page.locator('.is-between').first()).toBeVisible();
  });

  test('the calendar stops at the first and last supported years', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ range: { start: day(1, 0, 1000), end: null } }); picker.open();');
    await page.locator('.picker__nav[data-step="-1"]').click();
    expect(await titles(page)).toEqual(['January 1000', 'February 1000']);
    await cell(page, '1000-01-01').focus();
    for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp']) await page.keyboard.press(key);
    await expect(cell(page, '1000-01-01')).toBeFocused();

    await page.evaluate('picker.setOptions({ range: { start: day(31, 11, 9999), end: null } })');
    expect(await titles(page)).toEqual(['November 9999', 'December 9999']);
    await page.locator('.picker__nav[data-step="1"]').click();
    expect(await titles(page)).toEqual(['November 9999', 'December 9999']);
    await cell(page, '9999-12-31').focus();
    for (const key of ['ArrowRight', 'ArrowDown', 'PageDown']) await page.keyboard.press(key);
    await expect(cell(page, '9999-12-31')).toBeFocused();

    // One month can go a month further than two.
    await page.evaluate('picker.setOptions({ months: 1 })');
    await page.locator('.picker__nav[data-step="1"]').click();
    await page.locator('.picker__nav[data-step="1"]').click();
    expect(await titles(page)).toEqual(['December 9999']);
  });
});

test.describe('languages', () => {
  test('Japanese is built in', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ locale: "ja", range: { start: day(3), end: day(8) } }); picker.open();');
    await expect(value(page)).toHaveText('2026/01/03～2026/01/08');
    expect(await titles(page)).toEqual(['2026年1月', '2026年2月']);
    await expect(page.locator('.picker__nav').first()).toHaveAttribute('aria-label', '前の月');
    await expect(page.locator('#root')).toHaveAttribute('lang', 'ja');
  });

  test('other languages start from English, and labels translates them', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ locale: "fr" })');
    await expect(value(page)).toHaveText('Select date range');
    await page.evaluate('picker.setOptions({ labels: { placeholder: "Choisir", nextMonth: "Mois suivant" } })');
    await expect(value(page)).toHaveText('Choisir');
    await expect(page.locator('.picker__nav[data-step="1"]')).toHaveAttribute('aria-label', 'Mois suivant');
    await expect(page.locator('.picker__nav[data-step="-1"]')).toHaveAttribute('aria-label', 'Previous month');
  });

  test('labels are text, never markup', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ labels: { placeholder: "<img src=x onerror=alert(1)>" } })');
    await expect(value(page)).toHaveText('<img src=x onerror=alert(1)>');
    await expect(page.locator('#root img')).toHaveCount(0);
  });

  for (const locale of ['en-US-u-ca-islamic', 'ja-JP-u-ca-japanese', 'th-TH', 'fa-IR', 'he-u-ca-hebrew']) {
    test(`days, titles and spoken dates stay on the Gregorian calendar: ${locale}`, async ({ page }) => {
      await setup(page);
      await page.evaluate(`mount({ locale: "${locale}", range: { start: day(3), end: day(8) } }); picker.open();`);
      const shown = await page.evaluate((tag) => {
        const gregorian = (options) => new Intl.DateTimeFormat(tag, { calendar: 'gregory', ...options });
        const number = new Intl.NumberFormat(tag, { useGrouping: false });
        const third = document.querySelector('[data-date="2026-01-03"]');
        return {
          title: document.querySelector('.month__title').textContent === gregorian({ year: 'numeric', month: 'long' }).format(day(1)),
          cell: third.textContent === number.format(3),
          spoken: third.ariaLabel === gregorian({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(day(3)),
          // The spoken date contains the same day number as the cell.
          agree: third.ariaLabel.includes(third.textContent),
          days: document.querySelector('.month').querySelectorAll('.day[data-date]').length
        };
      }, locale);
      expect(shown).toEqual({ title: true, cell: true, spoken: true, agree: true, days: 31 });
    });
  }

  test('day numbers use the digits of the language', async ({ page }) => {
    await setup(page);
    await page.evaluate('mount({ locale: "ar-EG", range: { start: day(3), end: day(8) } }); picker.open();');
    await expect(jan(page, 3)).toHaveText('٣');
    await expect(jan(page, 31)).toHaveText('٣١');
  });
});

test.describe('daylight saving time', () => {
  for (const [timezoneId, year, month, note] of [
    ['America/New_York', 2026, 2, 'clocks go forward on March 8'],
    ['America/New_York', 2026, 10, 'clocks go back on November 1'],
    ['America/Sao_Paulo', 2018, 10, 'midnight does not exist on November 4'],
    ['Africa/Cairo', 2026, 3, 'midnight does not exist on April 24']
  ]) {
    test.describe(`${timezoneId}, ${note}`, () => {
      test.use({ timezoneId });

      test('the month has every day once, and a range across the change is exact', async ({ page }) => {
        await setup(page);
        await page.evaluate(`mount({ months: 1, range: { start: day(1, ${month}, ${year}), end: null } }); picker.open();`);
        const result = await page.evaluate(() => {
          const dates = [...document.querySelectorAll('.day[data-date]')].map((d) => d.dataset.date);
          return { count: dates.length, unique: new Set(dates).size, sorted: dates.join() === [...dates].sort().join() };
        });
        const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        expect(result).toEqual({ count: length, unique: length, sorted: true });

        await page.evaluate('picker.setOptions({ range: { start: null, end: null } })');
        const days = page.locator('.day[data-date]');
        await days.first().click();
        await days.nth(14).click();
        const range = await page.evaluate('selected()');
        expect(range).toEqual([await days.first().getAttribute('data-date'), await days.nth(14).getAttribute('data-date')]);
        await expect(page.locator('.is-between')).toHaveCount(13);
      });
    });
  }
});

test.describe('lifecycle', () => {
  test('destroy puts the element back as it was', async ({ page }) => {
    await setup(page, { html: '<div id="root" class="field" lang="fr" style="color: red; --accent: blue;"><b>original</b> text</div>' });
    const result = await page.evaluate(() => {
      const root = document.getElementById('root');
      const before = root.outerHTML;
      const child = root.firstChild;
      mount({ accentColor: '#2563eb', radius: 12, theme: 'dark', locale: 'ja' });
      picker.open();
      const during = root.outerHTML !== before;
      picker.destroy();
      return { during, restored: root.outerHTML === before, sameNodes: root.firstChild === child };
    });
    expect(result).toEqual({ during: true, restored: true, sameNodes: true });
  });

  test('an element that already had the picker class keeps it', async ({ page }) => {
    await setup(page, { html: '<div id="root" class="picker"></div>' });
    await page.evaluate('mount(); picker.destroy();');
    await expect(page.locator('#root')).toHaveClass('picker');
  });

  test('destroy removes the document listeners, and is safe to repeat', async ({ page }) => {
    await setup(page);
    const counts = await page.evaluate(() => {
      const listeners = new Set();
      const add = document.addEventListener.bind(document);
      const remove = document.removeEventListener.bind(document);
      document.addEventListener = (type, fn, ...rest) => { listeners.add(fn); add(type, fn, ...rest); };
      document.removeEventListener = (type, fn, ...rest) => { listeners.delete(fn); remove(type, fn, ...rest); };
      mount();
      const during = listeners.size;
      picker.destroy();
      picker.destroy();
      return [during, listeners.size];
    });
    expect(counts).toEqual([2, 0]);
  });

  test('a destroyed picker ignores further calls', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await setup(page, { html: '<div id="root"><b>original</b></div>' });
    await page.evaluate(() => {
      mount({ range: { start: day(3), end: day(8) } });
      picker.destroy();
      picker.open();
      picker.close();
      picker.setOptions({ months: 1 });
    });
    await expect(page.locator('#root')).toHaveText('original');
    await expect(page.locator('.picker__trigger')).toHaveCount(0);
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    expect(errors).toEqual([]);
  });

  test('creating a picker twice on one element replaces the first', async ({ page }) => {
    await setup(page, { html: '<div id="root"><b>original</b></div><input id="after">' });
    await page.evaluate(() => {
      mount({ range: { start: day(3), end: day(8) } });
      window.first = picker;
      mount({ range: { start: day(10), end: day(12) } });
      picker.open();
    });
    await expect(page.locator('.picker__trigger')).toHaveCount(1);
    await expect(value(page)).toHaveText('Jan 10 – 12, 2026');

    // The first picker is gone: it cannot remove the second, and it does not answer clicks.
    await page.evaluate('first.destroy(); first.open();');
    await expect(page.locator('.picker__trigger')).toHaveCount(1);
    await jan(page, 20).click();
    await jan(page, 22).click();
    expect(await page.evaluate('calls.length')).toBe(1);

    await page.evaluate('picker.destroy()');
    await expect(page.locator('#root')).toHaveText('original');
  });

  test('opening and closing many times leaves one clean calendar', async ({ page }) => {
    await setup(page);
    await page.evaluate(() => {
      mount({ range: { start: day(3), end: day(8) } });
      for (let i = 0; i < 100; i++) {
        picker.open();
        picker.close();
      }
      picker.open();
    });
    await expect(page.locator('.month')).toHaveCount(2);
    await expect(page.locator('.picker__nav')).toHaveCount(2);
    expect(await expanded(page)).toBe('true');
    await trigger(page).click();
    expect(await expanded(page)).toBe('false');
    await trigger(page).click();
    expect(await expanded(page)).toBe('true');
    expect(await page.evaluate('calls.length')).toBe(0);
  });

  test('a picker whose element was removed from the page can still be destroyed', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await setup(page);
    await page.evaluate(() => {
      mount({ autoClose: true, range: { start: day(3), end: day(8) } });
      picker.open();
      document.getElementById('root').remove();
      picker.setOptions({ months: 1 });
      picker.close();
      picker.destroy();
    });
    await page.locator('#after').click();
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('several pickers work side by side', async ({ page }) => {
    await setup(page, { html: '<div id="root"></div><div id="second"></div><input id="after">' });
    await page.evaluate(() => {
      mount({ range: { start: day(3), end: day(8) } });
      window.first = picker;
      window.second = createDateRangePicker(document.getElementById('second'), { locale: 'ja', months: 1 });
      first.open();
    });
    await page.locator('#root').locator('.day[data-date="2026-01-20"]').click();
    await page.locator('#root').locator('.day[data-date="2026-01-22"]').click();
    expect(await page.evaluate('Object.values(first.getRange()).map(key)')).toEqual(['2026-01-20', '2026-01-22']);
    expect(await page.evaluate('second.getRange()')).toEqual({ start: null, end: null });
    await expect(page.locator('#second .picker__value')).toHaveText('日付範囲を選択');

    // A click outside closes every open picker.
    await page.evaluate('second.open()');
    await page.locator('#after').click();
    expect(await page.locator('.picker__trigger').evaluateAll((all) => all.map((t) => t.ariaExpanded))).toEqual(['false', 'false']);
  });
});

test.describe('strict pages', () => {
  test('works where Trusted Types are enforced', async ({ page, browserName }) => {
    const violations = [];
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.exposeFunction('reportViolation', (directive) => violations.push(directive));

    await page.route('http://picker.test/**', (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (name === '') {
        return route.fulfill({
          contentType: 'text/html',
          headers: { 'Content-Security-Policy': "require-trusted-types-for 'script'; default-src 'self'" },
          body: '<!DOCTYPE html><link rel="stylesheet" href="/date-range-picker.css"><div id="root"></div><script src="/date-range-picker.js"></script>'
        });
      }
      return route.fulfill({ path: path.join(ROOT, name) });
    });
    await page.goto('http://picker.test/');
    await page.evaluate(() => {
      document.addEventListener('securitypolicyviolation', (e) => reportViolation(e.effectiveDirective));
      const picker = createDateRangePicker(document.getElementById('root'), { range: { start: new Date(2026, 0, 3), end: new Date(2026, 0, 8) } });
      picker.open();
      picker.setOptions({ locale: 'ja', months: 1 });
    });

    // Every engine must come through without an error; the ones that enforce the policy prove the point.
    await expect(page.locator('.picker__trigger svg')).toHaveCount(2);
    await expect(page.locator('.picker__nav svg path')).toHaveCount(2);
    await expect(page.locator('.day[data-date]')).toHaveCount(31);
    expect(errors, browserName).toEqual([]);
    expect(violations).toEqual([]);
  });

  test('the source never assigns HTML strings', () => {
    const source = fs.readFileSync(path.join(ROOT, 'date-range-picker.js'), 'utf8');
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
  });
});
