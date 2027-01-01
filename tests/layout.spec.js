const { test, expect } = require('@playwright/test');
const { setup, fileUrl, trigger, value, jan } = require('./helpers');

const RANGE = '{ range: { start: day(3), end: day(8) } }';
const box = (page, selector) => page.locator(selector).first().boundingBox();
const boxes = (page, selector) => page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));

test.describe('layout', () => {
  // Positions are measured, so nothing may still be sliding into place.
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('two months sit side by side where there is room', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    const [first, second] = await boxes(page, '.month');
    expect(second.top).toBe(first.top);
    expect(second.left).toBe(first.right + 36);
    expect(first.width).toBe(280);
    expect((await box(page, '.picker__panel')).width).toBe(630);
  });

  test('one month is as wide as its seven days', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount({ months: 1 }); picker.open();`);
    expect((await box(page, '.picker__panel')).width).toBe(314);
  });

  for (const width of [320, 500]) {
    test(`a ${width}px container on a wide screen stacks the months inside it`, async ({ page }) => {
      await setup(page, { width: 1280, html: `<div id="parent" style="width: ${width}px"><div id="root"></div></div>` });
      await page.evaluate(`mount(${RANGE}); picker.open();`);
      const parent = await box(page, '#parent');
      const panel = await box(page, '.picker__panel');
      const [first, second] = await boxes(page, '.month');

      expect(panel.x + panel.width).toBeLessThanOrEqual(parent.x + parent.width);
      expect(second.top).toBeGreaterThan(first.bottom);
      expect(second.left).toBe(first.left);
      expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
      // Seven equal columns, none of them clipped.
      const days = await boxes(page, '.month:first-of-type .day');
      expect(Math.max(...days.map((d) => d.right))).toBeLessThanOrEqual(first.right + 0.5);
      const widths = days.map((d) => d.width);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.5);
    });
  }

  test('on a narrow screen the picker takes the full width', async ({ page }) => {
    await setup(page, { width: 390 });
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    const root = await box(page, '#root');
    const panel = await box(page, '.picker__panel');
    expect(panel.width).toBe(root.width);
    expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
  });

  for (const [name, width, months] of [['side by side', 1000, 2], ['stacked', 390, 2], ['single', 1000, 1], ['single, narrow', 390, 1]]) {
    test(`the month buttons sit at the top corners and can be clicked: ${name}`, async ({ page }) => {
      await setup(page, { width });
      await page.evaluate(`mount({ months: ${months}, range: { start: day(3), end: day(8) } }); picker.open();`);
      const panel = await box(page, '.picker__panel');
      const previous = await box(page, '.picker__nav[data-step="-1"]');
      const next = await box(page, '.picker__nav[data-step="1"]');
      const title = await box(page, '.month__title');

      expect(previous.x - panel.x).toBe(17);
      expect(panel.x + panel.width - (next.x + next.width)).toBe(17);
      expect(previous.y).toBe(next.y);
      // Level with the first month's title.
      expect(Math.abs(previous.y + previous.height / 2 - (title.y + title.height / 2))).toBeLessThanOrEqual(1);

      await page.locator('.picker__nav[data-step="1"]').click();
      await expect(page.locator('.month__title').first()).toHaveText('February 2026');
      await page.locator('.picker__nav[data-step="-1"]').click();
      await expect(page.locator('.month__title').first()).toHaveText('January 2026');
    });
  }

  test('a closed calendar takes up no room, before and after it has been opened', async ({ page }) => {
    await setup(page, { html: '<div id="root"></div><p id="below">below</p>' });
    await page.evaluate(`mount(${RANGE})`);
    const closed = (await box(page, '#below')).y;
    expect((await box(page, '#root')).height).toBe(36);

    await page.evaluate('picker.open()');
    await expect(page.locator('.picker__panel')).toBeVisible();
    expect((await box(page, '#below')).y).toBeGreaterThan(closed + 300);

    await page.evaluate('picker.close()');
    await expect(page.locator('.picker__panel')).toBeHidden();
    expect((await box(page, '#below')).y).toBe(closed);
  });

  test('the documented CSS lays the calendar over the page instead', async ({ page }) => {
    const recipe = '#root { position: relative; } #root .picker__panel { position: absolute; top: calc(100% + 4px); left: 0; z-index: 10; width: max-content; }';
    for (const [width, panelWidth, stacked] of [[900, 630, false], [320, 320, true]]) {
      await setup(page, { width: 1280, html: `<div id="parent" style="width: ${width}px"><div id="root"></div><p id="below">below</p></div>` });
      await page.addStyleTag({ content: recipe });
      await page.evaluate(`mount(${RANGE})`);
      const below = (await box(page, '#below')).y;
      const inFlow = (await box(page, '.picker__trigger')).y + 36;

      await page.evaluate('picker.open()');
      const panel = await box(page, '.picker__panel');
      const [first, second] = await boxes(page, '.month');
      expect((await box(page, '#below')).y).toBe(below);
      expect(panel.y).toBe(inFlow + 4);
      expect(panel.width).toBe(panelWidth);
      expect(second.top > first.bottom).toBe(stacked);
    }
  });

  test('styles stay inside the picker', async ({ page }) => {
    await setup(page, {
      html: `<div id="root"></div>
        <div id="outside">
          <div class="day is-start is-between is-single day--outside"><span class="day__label">1</span></div>
          <section class="month"><div class="month__header"><h2 class="month__title">Title</h2></div>
            <div class="month__weekdays"><span class="month__weekday">Mo</span></div><div class="month__days"></div></section>
          <button class="plain">Button</button>
        </div>`
    });
    const computed = () => page.evaluate(() => {
      const style = (selector, ...properties) => {
        const computedStyle = getComputedStyle(document.querySelector(`#outside ${selector}`));
        return properties.map((property) => computedStyle[property]);
      };
      return [
        style('.day', 'display', 'height', 'fontSize', 'fontWeight', 'backgroundColor', 'color', 'pointerEvents', 'borderTopLeftRadius'),
        style('.day__label', 'display', 'fontWeight', 'backgroundColor', 'boxShadow'),
        style('.month', 'flexGrow', 'width', 'minWidth'),
        style('.month__header', 'display', 'height', 'marginBottom', 'paddingLeft'),
        style('.month__title', 'fontSize', 'letterSpacing', 'textAlign', 'margin'),
        style('.month__weekdays', 'display', 'marginBottom'),
        style('.month__weekday', 'fontSize', 'color', 'textAlign'),
        style('.month__days', 'display', 'rowGap'),
        style('.plain', 'font', 'backgroundColor', 'borderTopWidth', 'cursor')
      ];
    });

    // The page's own elements look the same whether or not a picker's stylesheet is present.
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    const withPicker = await computed();
    await page.evaluate('document.querySelector("style").remove()');
    expect(withPicker).toEqual(await computed());
  });
});

test.describe('motion and contrast', () => {
  test('reduced motion turns the transitions off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    const durations = await page.evaluate(() =>
      ['.picker__panel', '.picker__trigger', '.picker__chevron', '.picker__nav', '.day__label'].map((selector) =>
        Math.max(...getComputedStyle(document.querySelector(selector)).transitionDuration.split(',').map(parseFloat))
      )
    );
    expect(durations).toEqual([0, 0, 0, 0, 0]);

    await page.evaluate('picker.close()');
    await expect(page.locator('.picker__panel')).toBeHidden({ timeout: 100 });
  });

  test('the calendar fades by default', async ({ page }) => {
    await setup(page);
    await page.evaluate(`mount(${RANGE})`);
    expect(await page.evaluate('getComputedStyle(document.querySelector(".picker__panel")).transitionDuration')).toContain('0.2s');
  });

  test('forced colors keep the selection and the focus ring visible', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit has no forced colors mode');
    await page.emulateMedia({ forcedColors: 'active' });
    await setup(page);
    await page.evaluate(`mount(${RANGE}); picker.open();`);
    await jan(page, 20).focus();
    await page.keyboard.press('ArrowRight');

    const styles = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.cssText = 'forced-color-adjust: none; background-color: Highlight; color: CanvasText;';
      const highlight = getComputedStyle(probe).backgroundColor;
      const label = (date) => getComputedStyle(document.querySelector(`[data-date="2026-01-${date}"] .day__label`));
      return {
        start: label('03').backgroundColor === highlight,
        between: label('05').backgroundColor === highlight,
        end: label('08').backgroundColor === highlight,
        unselected: label('15').backgroundColor !== highlight,
        endpointOutline: label('03').outlineStyle,
        betweenOutline: label('05').outlineStyle,
        focusOutline: [label('21').outlineStyle, label('21').outlineWidth],
        triggerOutline: getComputedStyle(document.querySelector('.picker__trigger')).outlineStyle
      };
    });
    expect(styles).toEqual({
      start: true,
      between: true,
      end: true,
      unselected: true,
      endpointOutline: 'solid',
      betweenOutline: 'none',
      focusOutline: ['solid', '3px'],
      triggerOutline: 'none'
    });

    // Keyboard focus on the trigger shows an outline, which forced colors paints in a system color.
    await page.keyboard.press('Escape');
    await expect(trigger(page)).toBeFocused();
    const outline = await page.evaluate(() => {
      const el = document.querySelector('.picker__trigger');
      return [el.matches(':focus-visible'), getComputedStyle(el).outlineStyle];
    });
    expect(outline).toEqual([true, 'solid']);
  });
});

test.describe('demo pages', () => {
  for (const [file, placeholder, snippet] of [
    ['index.html', 'Nov 3 – Dec 10, 2026', "createDateRangePicker(element, {\n  months: 1\n});"],
    ['ja/index.html', '2026/11/03～2026/12/10', "createDateRangePicker(element, {\n  months: 1,\n  locale: 'ja'\n});"]
  ]) {
    test(`${file}: the picker runs, and the settings drive it and the code`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => message.type() === 'error' && !/net::|Failed to load resource|fonts\./.test(message.text()) && errors.push(message.text()));
      await page.route(/^https?:/, (route) => route.abort());
      await page.goto(fileUrl(file));

      await expect(value(page)).toHaveText(placeholder);
      await expect(page.locator('.month')).toHaveCount(2);
      await expect(trigger(page)).toHaveAttribute('aria-expanded', 'true');

      await page.check('[name=months][value="1"]');
      await expect(page.locator('.month')).toHaveCount(1);
      await expect(page.locator('.settings code').first()).toHaveText(snippet);
      await expect(trigger(page)).toHaveAttribute('aria-expanded', 'true');

      // The settings stay where they are while the calendar is closed.
      const before = await page.locator('.settings').boundingBox();
      await trigger(page).click();
      await expect(trigger(page)).toHaveAttribute('aria-expanded', 'false');
      await page.waitForTimeout(300);
      expect(await page.locator('.settings').boundingBox()).toEqual(before);
      expect(errors).toEqual([]);
    });
  }
});
