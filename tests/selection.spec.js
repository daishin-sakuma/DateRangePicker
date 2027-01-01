const { test, expect } = require('@playwright/test');
const { setup, trigger, value, jan, expanded } = require('./helpers');

const RANGE = '{ range: { start: day(3), end: day(8) } }';
const mount = (page, options = RANGE) => page.evaluate(`mount(${options}); picker.open();`);

test.beforeEach(async ({ page }) => {
  await setup(page);
});

test.describe('selecting a range', () => {
  test('two clicks select a range and notify once', async ({ page }) => {
    await mount(page, '{}');
    await jan(page, 9).click();
    await expect(value(page)).toHaveText('Jan 9, 2026 –');
    expect(await page.evaluate('calls.length')).toBe(0);
    await jan(page, 12).click();
    await expect(value(page)).toHaveText('Jan 9 – 12, 2026');
    expect(await page.evaluate('calls.map((r) => [key(r.start), key(r.end)])')).toEqual([['2026-01-09', '2026-01-12']]);
  });

  test('clicking the later day first still orders the range', async ({ page }) => {
    await mount(page, '{}');
    await jan(page, 12).click();
    await jan(page, 9).click();
    expect(await page.evaluate('selected()')).toEqual(['2026-01-09', '2026-01-12']);
    expect(await page.evaluate('calls.length')).toBe(1);
  });

  test('the preview follows the pointer without being announced as selected', async ({ page }) => {
    await mount(page, '{}');
    await jan(page, 9).click();
    await jan(page, 12).hover();
    await expect(jan(page, 11)).toHaveClass(/is-between/);
    await expect(jan(page, 12)).toHaveClass(/is-end/);
    await expect(jan(page, 9)).toHaveAttribute('aria-pressed', 'true');
    await expect(jan(page, 11)).toHaveAttribute('aria-pressed', 'false');
    await jan(page, 12).click();
    await expect(jan(page, 11)).toHaveAttribute('aria-pressed', 'true');
  });

  test('closing during a selection restores the range without notifying', async ({ page }) => {
    await mount(page);
    await jan(page, 20).click();
    await jan(page, 22).hover();
    await page.keyboard.press('Escape');
    expect(await expanded(page)).toBe('false');
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    expect(await page.evaluate('calls.length')).toBe(0);
    await expect(trigger(page)).toBeFocused();
  });
});

test.describe('re-editing an endpoint', () => {
  test('moving the endpoint notifies once', async ({ page }) => {
    await mount(page);
    await jan(page, 3).click();
    await jan(page, 5).click();
    expect(await page.evaluate('selected()')).toEqual(['2026-01-05', '2026-01-08']);
    expect(await page.evaluate('calls.length')).toBe(1);
  });

  test('clicking it again without moving selects just that day, once', async ({ page }) => {
    await mount(page);
    await jan(page, 3).click();
    await jan(page, 3).click();
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-03']);
    expect(await page.evaluate('calls.length')).toBe(1);
  });

  test('moving away and back cancels: nothing changes, nothing is notified, autoClose does not run', async ({ page }) => {
    await mount(page, '{ range: { start: day(3), end: day(8) }, autoClose: true }');
    await jan(page, 3).click();
    await jan(page, 4).hover();
    await jan(page, 3).hover();
    await jan(page, 3).click();
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    expect(await page.evaluate('calls.length')).toBe(0);
    await page.waitForTimeout(400);
    expect(await expanded(page)).toBe('true');
  });

  test('leaving the calendar and coming back also counts as moving away', async ({ page }) => {
    await mount(page);
    await jan(page, 3).click();
    await page.mouse.move(950, 850);
    await jan(page, 3).hover();
    await jan(page, 3).click();
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    expect(await page.evaluate('calls.length')).toBe(0);
  });

  test('moving onto the space between days also counts as moving away', async ({ page }) => {
    await mount(page);
    await jan(page, 3).click();
    await page.locator('.month__title').first().hover();
    await jan(page, 3).hover();
    await jan(page, 3).click();
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    expect(await page.evaluate('calls.length')).toBe(0);
  });
});

test.describe('dates are never shared with the page', () => {
  test('changing the dates onChange received does not change the picker', async ({ page }) => {
    await mount(page, '{}');
    await jan(page, 12).click();
    await jan(page, 9).click();
    await page.evaluate('calls[0].start.setDate(7); calls[0].end.setDate(20);');
    expect(await page.evaluate('selected()')).toEqual(['2026-01-09', '2026-01-12']);
  });

  test('changing the dates getRange() returned does not change the picker', async ({ page }) => {
    await mount(page);
    await page.evaluate('picker.getRange().start.setDate(5); picker.getRange().end.setMonth(6);');
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    await expect(value(page)).toHaveText('Jan 3 – 8, 2026');
  });

  test('changing the dates passed in does not change the picker', async ({ page }) => {
    await page.evaluate(() => {
      window.mine = { start: day(3), end: day(8) };
      mount({ range: mine });
      mine.start.setDate(1);
      mine.end = day(30);
    });
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);

    await page.evaluate(() => {
      window.next = { start: day(10), end: day(12) };
      picker.setOptions({ range: next });
      next.start.setDate(1);
    });
    expect(await page.evaluate('selected()')).toEqual(['2026-01-10', '2026-01-12']);
  });

  test('a single day comes back as two separate dates at local midnight', async ({ page }) => {
    await mount(page);
    await jan(page, 3).click();
    await jan(page, 3).click();
    expect(await page.evaluate('calls[0].start !== calls[0].end')).toBe(true);
    expect(await page.evaluate('const r = picker.getRange(); r.start !== r.end')).toBe(true);

    await page.evaluate('picker.setOptions({ range: { start: new Date(2026, 0, 3, 23, 59), end: new Date(2026, 0, 8, 12) } })');
    expect(await page.evaluate('Object.values(picker.getRange()).map((d) => d.getHours() + d.getMinutes())')).toEqual([0, 0]);
  });

  test('the defaults cannot be changed, and pickers do not affect each other', async ({ page }) => {
    const frozen = await page.evaluate(() => {
      const { defaults } = createDateRangePicker;
      return [defaults, defaults.range, defaults.labels].map(Object.isFrozen);
    });
    expect(frozen).toEqual([true, true, true]);

    await page.evaluate(() => {
      const second = document.body.appendChild(document.createElement('div'));
      mount();
      window.other = createDateRangePicker(second);
      picker.setOptions({ range: { start: day(3), end: day(8) } });
    });
    expect(await page.evaluate('other.getRange()')).toEqual({ start: null, end: null });
  });
});

test.describe('ranges set from outside', () => {
  test('a reversed range is put in order', async ({ page }) => {
    await mount(page, '{ range: { start: day(8), end: day(3) } }');
    expect(await page.evaluate('selected()')).toEqual(['2026-01-03', '2026-01-08']);
    await expect(value(page)).toHaveText('Jan 3 – 8, 2026');
  });

  test('a lone end becomes the start, and nothing else is highlighted', async ({ page }) => {
    await mount(page, '{ range: { start: null, end: day(8) } }');
    expect(await page.evaluate('selected()')).toEqual(['2026-01-08', null]);
    await expect(value(page)).toHaveText('Jan 8, 2026 –');
    await expect(page.locator('.is-between')).toHaveCount(0);
    await expect(page.locator('.day[aria-pressed="true"]')).toHaveCount(1);
    await expect(jan(page, 8)).toHaveAttribute('aria-pressed', 'true');
  });

  test('a range with only a start is completed by the next click', async ({ page }) => {
    await mount(page, '{ range: { start: day(8), end: null } }');
    await jan(page, 5).click();
    expect(await page.evaluate('selected()')).toEqual(['2026-01-05', '2026-01-08']);
    expect(await page.evaluate('calls.length')).toBe(1);
  });

  test('a range outside the months on screen is brought into view', async ({ page }) => {
    await mount(page);
    await page.evaluate('picker.setOptions({ range: { start: day(31, 2), end: day(1, 3) } })');
    await expect(value(page)).toHaveText('Mar 31 – Apr 1, 2026');
    await expect(page.locator('.month__title')).toHaveText(['March 2026', 'April 2026']);
    await expect(page.locator('.is-start')).toHaveCount(1);
  });

  test('a range already on screen does not move the view', async ({ page }) => {
    await mount(page);
    await page.evaluate('picker.setOptions({ range: { start: day(10, 1), end: day(12, 1) } })');
    await expect(page.locator('.month__title')).toHaveText(['January 2026', 'February 2026']);
  });
});

test.describe('timers', () => {
  test('autoClose closes after a range is selected', async ({ page }) => {
    await mount(page, '{ autoClose: true }');
    await jan(page, 9).click();
    await jan(page, 12).click();
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('turning autoClose off cancels a close that was already on its way', async ({ page }) => {
    await mount(page, '{ autoClose: true }');
    await jan(page, 9).click();
    await jan(page, 12).click();
    await page.evaluate('picker.setOptions({ autoClose: false })');
    await page.waitForTimeout(400);
    expect(await expanded(page)).toBe('true');
  });

  test('turning closeOnLeave off cancels a close that was already on its way', async ({ page }) => {
    await mount(page, '{ closeOnLeave: true }');
    await jan(page, 9).hover();
    await page.mouse.move(950, 850);
    await page.evaluate('picker.setOptions({ closeOnLeave: false })');
    await page.waitForTimeout(400);
    expect(await expanded(page)).toBe('true');
  });

  test('onChange may reopen, reconfigure or destroy the picker', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await mount(page, '{ autoClose: true, onChange: () => picker.setOptions({ autoClose: false }) }');
    await jan(page, 9).click();
    await jan(page, 12).click();
    await page.waitForTimeout(400);
    expect(await expanded(page)).toBe('true');

    await mount(page, '{ autoClose: true, onChange: () => picker.destroy() }');
    await jan(page, 9).click();
    await jan(page, 12).click();
    await page.waitForTimeout(400);
    await expect(page.locator('.picker__trigger')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
