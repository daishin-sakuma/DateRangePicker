const { test, expect } = require('@playwright/test');
const { setup, trigger, cell, jan, expanded, tab } = require('./helpers');

const RANGE = '{ range: { start: day(3), end: day(8) } }';
const focusedDate = (page) => page.evaluate('document.activeElement.dataset.date ?? null');
const titles = (page) => page.locator('.month__title').allTextContents();

test.describe('closed calendar', () => {
  for (const width of [390, 700, 701, 1000]) {
    for (const months of [1, 2]) {
      test(`Tab and Shift+Tab skip it: ${width}px wide, ${months} month(s)`, async ({ page, browserName }) => {
        await setup(page, { width });
        await page.evaluate(`mount({ months: ${months}, range: { start: day(3), end: day(8) } })`);

        await trigger(page).focus();
        await tab(page, browserName);
        await expect(page.locator('#after')).toBeFocused();
        await tab(page, browserName, { back: true });
        await expect(trigger(page)).toBeFocused();
        expect(await expanded(page)).toBe('false');
      });
    }
  }

  test('Tab skips it right after closing, and once the fade-out has finished', async ({ page, browserName }) => {
    await setup(page, { width: 390 });
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    await jan(page, 3).focus();
    await page.keyboard.press('Escape');
    await expect(trigger(page)).toBeFocused();
    await tab(page, browserName);
    await expect(page.locator('#after')).toBeFocused();

    await page.waitForTimeout(350);
    await trigger(page).focus();
    await tab(page, browserName);
    await expect(page.locator('#after')).toBeFocused();
  });

  test('nothing inside can take focus or a click, and it takes up no space', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE})`);
    const state = await page.evaluate(() => {
      const panel = document.querySelector('.picker__panel');
      panel.querySelector('.picker__nav').focus();
      panel.querySelector('.day[data-date]').click();
      return {
        inert: panel.inert,
        focusInside: panel.contains(document.activeElement),
        height: document.getElementById('root').getBoundingClientRect().height,
        calls: calls.length
      };
    });
    expect(state).toEqual({ inert: true, focusInside: false, height: 36, calls: 0 });
  });
});

test.describe('opening from the keyboard', () => {
  for (const width of [390, 1000]) {
    for (const key of ['ArrowDown', 'Enter', 'Space']) {
      test(`${key} opens it with a day focused, and arrows work at once: ${width}px wide`, async ({ page }) => {
        await setup(page, { width });
        await page.evaluate(`mount(${RANGE})`);
        await trigger(page).focus();
        await page.keyboard.press(key);
        // No waiting: the day has focus as soon as the key is handled.
        expect(await focusedDate(page)).toBe('2026-01-03');
        expect(await expanded(page)).toBe('true');
        await page.keyboard.press('ArrowRight');
        expect(await focusedDate(page)).toBe('2026-01-04');
      });
    }
  }

  test('a mouse click opens it without moving focus into the calendar', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE})`);
    await trigger(page).click();
    expect(await expanded(page)).toBe('true');
    expect(await page.evaluate('document.querySelector(".picker__panel").contains(document.activeElement)')).toBe(false);
  });

  test('only one day is a Tab stop', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    await expect(page.locator('.day[tabindex="0"]')).toHaveCount(1);
    await jan(page, 20).focus();
    await expect(page.locator('.day[tabindex="0"]')).toHaveCount(1);
    await expect(jan(page, 20)).toHaveAttribute('tabindex', '0');
  });
});

test.describe('focus is kept', () => {
  test.beforeEach(async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
  });

  test('changing the look leaves the days, and the focus on one of them, alone', async ({ page }) => {
    await jan(page, 9).focus();
    const same = await page.evaluate(() => {
      const before = document.activeElement;
      picker.setOptions({ theme: 'dark', radius: 20, accentColor: '#2563eb', showIcon: false, autoClose: true });
      return before === document.activeElement && before.isConnected;
    });
    expect(same).toBe(true);
    expect(await focusedDate(page)).toBe('2026-01-09');
  });

  test('changing what the days show keeps focus on the same date', async ({ page }) => {
    await jan(page, 9).focus();
    for (const options of ['{ weekStartsOn: 1 }', '{ locale: "ja" }', '{ months: 1 }', '{ range: { start: day(5), end: day(6) } }']) {
      await page.evaluate(`picker.setOptions(${options})`);
      expect(await focusedDate(page), options).toBe('2026-01-09');
    }
  });

  test('when the focused date leaves the screen, focus stays in the calendar', async ({ page }) => {
    await cell(page, '2026-02-10').focus();
    await page.evaluate('picker.setOptions({ months: 1 })');
    expect(await focusedDate(page)).toBe('2026-01-03');
  });

  test('changing options from elsewhere on the page does not take focus', async ({ page }) => {
    await page.locator('#after').focus();
    await page.evaluate('picker.setOptions({ months: 1, locale: "ja", range: { start: day(5), end: day(6) } })');
    await expect(page.locator('#after')).toBeFocused();
  });

  test('the month buttons keep focus while the months change', async ({ page }) => {
    const next = page.locator('.picker__nav[data-step="1"]');
    await next.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(next).toBeFocused();
    expect(await titles(page)).toEqual(['March 2026', 'April 2026']);
  });
});

test.describe('moving between days', () => {
  const start = async (page, date, options = '') => {
    await setup(page);
    await page.evaluate(`mount({ range: { start: new Date(${date}), end: null }, ${options} }); picker.open();`);
    await page.locator('.day[tabindex="0"]').focus();
  };

  const moves = [
    ['ArrowRight crosses into the next month', '2026, 0, 31', 'ArrowRight', '2026-02-01'],
    ['ArrowRight crosses into the next year', '2026, 11, 31', 'ArrowRight', '2027-01-01'],
    ['ArrowLeft crosses into the previous year', '2027, 0, 1', 'ArrowLeft', '2026-12-31'],
    ['ArrowDown moves a week ahead', '2026, 0, 28', 'ArrowDown', '2026-02-04'],
    ['ArrowUp moves a week back', '2026, 0, 3', 'ArrowUp', '2025-12-27'],
    ['ArrowRight reaches February 29 in a leap year', '2028, 1, 28', 'ArrowRight', '2028-02-29'],
    ['ArrowRight skips February 29 in other years', '2026, 1, 28', 'ArrowRight', '2026-03-01'],
    ['PageDown from the 31st stops at the end of a shorter month', '2026, 0, 31', 'PageDown', '2026-02-28'],
    ['PageDown from the 31st stops at February 29 in a leap year', '2028, 0, 31', 'PageDown', '2028-02-29'],
    ['PageUp from the 31st stops at the end of a shorter month', '2026, 2, 31', 'PageUp', '2026-02-28'],
    ['PageDown crosses into the next year', '2026, 11, 15', 'PageDown', '2027-01-15'],
    ['PageUp crosses into the previous year', '2026, 0, 15', 'PageUp', '2025-12-15'],
    ['Home goes to Sunday when weeks start on Sunday', '2026, 0, 7', 'Home', '2026-01-04'],
    ['End goes to Saturday when weeks start on Sunday', '2026, 0, 7', 'End', '2026-01-10'],
    ['Home goes to Monday when weeks start on Monday', '2026, 0, 7', 'Home', '2026-01-05', 'weekStartsOn: 1'],
    ['End goes to Sunday when weeks start on Monday', '2026, 0, 7', 'End', '2026-01-11', 'weekStartsOn: 1']
  ];

  for (const [name, date, key, expected, options] of moves) {
    test(name, async ({ page }) => {
      await start(page, date, options);
      await page.keyboard.press(key);
      expect(await focusedDate(page)).toBe(expected);
      await expect(cell(page, expected)).toBeVisible();
    });
  }

  test('the months follow the focused day', async ({ page }) => {
    await start(page, '2026, 0, 31');
    await page.keyboard.press('PageDown');
    expect(await titles(page)).toEqual(['January 2026', 'February 2026']);
    await page.keyboard.press('PageDown');
    expect(await titles(page)).toEqual(['February 2026', 'March 2026']);
    await page.keyboard.press('PageUp');
    await page.keyboard.press('PageUp');
    expect(await titles(page)).toEqual(['January 2026', 'February 2026']);
  });

  test('a range can be selected with the keyboard alone', async ({ page }) => {
    await start(page, '2026, 0, 3');
    await page.evaluate(`picker.setOptions({ range: { start: null, end: null } })`);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await expect(jan(page, 11)).toHaveClass(/is-end/);
    await page.keyboard.press('Enter');
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-11']);
    expect(await page.evaluate('calls.length')).toBe(1);
  });

  test('moving off an endpoint and back with the arrows cancels the edit', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    await jan(page, 3).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    expect(await page.evaluate('calls.length')).toBe(0);
  });
});

test.describe('Escape', () => {
  test('closes the calendar and returns focus to the trigger', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    await jan(page, 9).focus();
    await page.keyboard.press('Escape');
    expect(await expanded(page)).toBe('false');
    await expect(trigger(page)).toBeFocused();
  });

  test('closes only the picker that has focus', async ({ page }) => {
    await setup(page, { html: '<div id="root"></div><div id="second"></div><input id="after">' });
    await page.evaluate(() => {
      mount({ range: { start: day(3), end: day(8) } });
      window.first = picker;
      mount({ range: { start: day(3), end: day(8) } }, document.getElementById('second'));
      first.open();
      picker.open();
    });
    const states = () => page.locator('.picker__trigger').evaluateAll((all) => all.map((t) => t.ariaExpanded));

    await page.locator('#second .day[tabindex="0"]').focus();
    await page.keyboard.press('Escape');
    expect(await states()).toEqual(['true', 'false']);
  });

  test('is left to the field or dialog that has focus elsewhere', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    await page.locator('#after').focus();
    await page.keyboard.press('Escape');
    expect(await expanded(page)).toBe('true');
  });

  test('closes the calendar when nothing has focus', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open(); document.activeElement.blur();`);
    await page.keyboard.press('Escape');
    expect(await expanded(page)).toBe('false');
  });
});
