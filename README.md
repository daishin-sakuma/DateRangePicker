# DateRangePicker

A lightweight date range picker in vanilla JavaScript, with zero dependencies. No jQuery, no Moment.js, no framework and no build step: one JavaScript file and one CSS file, about 6.5 kB minified and gzipped.

[![npm version](https://img.shields.io/npm/v/vanilla-date-range-picker)](https://www.npmjs.com/package/vanilla-date-range-picker)
[![License: MIT](https://img.shields.io/github/license/daishin-sakuma/DateRangePicker)](LICENSE)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)
![Size: about 6.5 kB min+gzip](https://img.shields.io/badge/min%2Bgzip-~6.5%20kB-blue)

[![DateRangePicker showing a two-month calendar with a selected date range](assets/og-image.png)](https://daishin-sakuma.github.io/DateRangePicker/)

**[Live demo and documentation](https://daishin-sakuma.github.io/DateRangePicker/)** · **[日本語のドキュメント](https://daishin-sakuma.github.io/DateRangePicker/ja/)**

---

## Features

1. **Two-month calendar**
   - Two consecutive months side by side, navigated with `<` and `>`, or a single month.
   - Where there is no room for two months side by side, they stack vertically. The arrows stay at the top corners.
2. **Live range preview**
   - The range previews as the pointer moves; the second click commits it (and optionally closes the dropdown).
   - Row-level rounded bands for the range, outlined pills for the endpoints. Two adjacent days merge into a single pill.
3. **Re-editing**
   - Clicking an endpoint re-edits it while the other end stays fixed.
   - Clicking the same endpoint again without moving away selects just that day; moving away and back cancels the edit, and `onChange` is not called.
   - Closing mid-selection (outside click, `Esc`, or the trigger) restores the previous range.
4. **Light and dark themes** — follows the OS setting by default, or pin it to light or dark.
5. **One accent color** — pass any CSS color and every selection shade is derived from it.
6. **Keyboard and screen reader support** — see [Keyboard shortcuts](#keyboard-shortcuts). Selected days expose `aria-pressed`, and each day has a full spoken label. High-contrast (forced colors) mode and the reduced-motion setting are respected.
7. **Localized**
   - Month names, weekdays and the date format follow the `locale` option, in any language the browser supports.
   - English (the default) — weekdays: `Su Mo Tu We Th Fr Sa` · month headers: `November 2026` · trigger: `Nov 3 – Dec 10, 2026`, `Nov 3 – 10, 2026`, `Nov 3, 2026`, or `Dec 30, 2026 – Jan 2, 2027`.
   - Japanese (`locale: 'ja'`) — weekdays: `日 月 火 水 木 金 土` · month headers: `2026年11月` · trigger: `2026/11/03～2026/12/10`.

---

## Installation

Install it from npm:

```bash
npm install vanilla-date-range-picker
```

```js
import createDateRangePicker from 'vanilla-date-range-picker';
import 'vanilla-date-range-picker/date-range-picker.css';
```

Without a bundler, load the two files from the jsDelivr CDN instead. The script then defines `createDateRangePicker` as a global:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/vanilla-date-range-picker@1.8.0/date-range-picker.css" integrity="sha384-2dQw63LuzYd5MTMHtvaMKRWL/fNbsjJ1iM2Z3aR5gzKSOsBnaQp1dJKOAONrfg7a" crossorigin="anonymous">
<script src="https://cdn.jsdelivr.net/npm/vanilla-date-range-picker@1.8.0/date-range-picker.js" integrity="sha384-8SViZEItvWRm2xOWmfUAnwgMYhYlIO9qh/xLvqL9kX/lKd78bG25lXFbKHiVPt3f" crossorigin="anonymous"></script>
```

With the `integrity` values, the browser loads the files only if they are exactly the published ones.

You can also download `date-range-picker.js` and `date-range-picker.css` from this repository and serve them with your site.

---

## Usage

```html
<link rel="stylesheet" href="date-range-picker.css">
<div id="picker"></div>
<script src="date-range-picker.js"></script>
<script>
  const picker = createDateRangePicker(document.getElementById('picker'), {
    range: { start: new Date(2026, 10, 3), end: new Date(2026, 11, 10) },
    accentColor: '#2563eb',
    onChange: (range) => console.log(range)
  });

  picker.setOptions({ months: 1, weekStartsOn: 1 });
</script>
```

| Option | Default | Description |
| --- | --- | --- |
| `range` | `{ start: null, end: null }` | The selected range. The dates are copied without their time and put in order; a date given alone is a start waiting for its end |
| `accentColor` | `null` | Any CSS color for the selection; `null`, or a value that is not a color, keeps it monochrome |
| `openOnHover` | `false` | Open the dropdown when the mouse moves onto the trigger |
| `closeOnLeave` | `false` | Close the dropdown when the mouse leaves the trigger and calendar |
| `autoClose` | `false` | Close the dropdown once a range is committed |
| `months` | `2` | Months shown side by side (`1` or `2`) |
| `weekStartsOn` | `0` | `0` = Sunday, `1` = Monday |
| `radius` | `8` | Corner radius in px, `0` or more; `20` or more makes days fully round |
| `showIcon` | `true` | Show the calendar icon at the left of the trigger |
| `theme` | `'auto'` | `'auto'` follows the OS light/dark setting; `'light'` or `'dark'` pins it |
| `locale` | `'en-US'` | Language tag for month names, weekdays and the date format, such as `'ja'` or `'fr'` |
| `labels` | `{}` | Translations of the interface text (see [Languages](#languages)) |
| `onChange` | `() => {}` | Called with a copy of `{ start, end }` when a range is committed; not called when a selection is cancelled |

A value that is not valid, such as `months: 3`, a language tag the browser rejects or an invalid `Date`, throws a `TypeError` or `RangeError` and leaves the page and the picker as they were. Dates must be in the years 1000 to 9999. The calendar is Gregorian and laid out left to right in every language.

The returned object exposes these methods:

| Method | Description |
| --- | --- |
| `open()` | Opens the calendar |
| `close()` | Closes the calendar; a selection in progress is cancelled |
| `getRange()` | Returns a copy of the current `{ start, end }` |
| `setOptions(options)` | Changes any options, including `range` and `locale`; options left out keep their value |
| `destroy()` | Removes the picker and its event listeners, and puts the element back as it was |

`start` and `end` are `Date` objects at midnight local time. `onChange` and `getRange()` hand out copies, so changing those dates does not change the picker.

`createDateRangePicker.defaults` holds the default options. TypeScript types are in `date-range-picker.d.ts`.

The demo's settings panel shows the matching `createDateRangePicker(...)` call (non-default options only, without the demo's sample dates) with a **Copy** button, so a configuration tried there can be pasted straight into an app.

### Layout

The calendar is part of the page flow. It opens under the trigger and moves the content after it down; while it is closed it takes up no room. It is as wide as its months, 314 px for one and 630 px for two, or as wide as its container where that is narrower. Two months that do not fit side by side stack vertically.

To lay the calendar over the page instead, position the panel yourself:

```css
#picker {
  position: relative;
}

#picker .picker__panel {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 10;
  width: max-content;
}
```

### Languages

Set `locale` to a language tag such as `'ja'`, `'fr'` or `'de'`, or pass `navigator.language` to follow the visitor's browser. Month names, weekdays and the date format come from the browser's `Intl` API.

The remaining interface text, which is the placeholder and the names screen readers announce, is built in for English and Japanese. For other languages, translate it with `labels`:

```js
createDateRangePicker(element, {
  locale: 'fr',
  labels: {
    placeholder: 'Sélectionner une période',
    dateRange: 'Période',
    calendar: 'Calendrier',
    previousMonth: 'Mois précédent',
    nextMonth: 'Mois suivant'
  }
});
```

### With React, Vue or Svelte

The picker attaches to a DOM element, so it works inside any framework. Create it when the element mounts and call `destroy()` when it unmounts. In React, a ref keeps `onChange` pointing at the newest function the parent passed:

```jsx
import { useEffect, useRef } from 'react';
import createDateRangePicker from 'vanilla-date-range-picker';
import 'vanilla-date-range-picker/date-range-picker.css';

function DateRangeField({ onChange }) {
  const element = useRef(null);
  const latest = useRef(onChange);

  useEffect(() => {
    latest.current = onChange;
  });

  useEffect(() => {
    const picker = createDateRangePicker(element.current, {
      onChange: (range) => latest.current?.(range)
    });
    return () => picker.destroy();
  }, []);

  return <div ref={element} />;
}
```

---

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Enter`, `Space` or `↓` on the trigger | Open the calendar and focus a day |
| `←` `→` | Previous or next day |
| `↑` `↓` | Previous or next week |
| `Home` `End` | First or last day of the week |
| `PageUp` `PageDown` | Previous or next month |
| `Enter` or `Space` on a day | Select the day |
| `Esc` | Close the calendar and return focus to the trigger |

---

## Browser support

Current versions of Chrome, Edge, Firefox and Safari. The styles use the CSS `light-dark()` and `color-mix()` functions, so the picker needs Chrome or Edge 123, Firefox 120, Safari 17.5, or newer.

---

## Project Structure

| File | Role |
| --- | --- |
| `date-range-picker.js` | The component: state, rendering, and interactions (no dependencies) |
| `date-range-picker.css` | Component styles; tokens are scoped to `.picker`, selection colors derive from `--accent` |
| `date-range-picker.d.ts` | TypeScript types |
| `tests/`, `playwright.config.js` | Browser tests, run in Chromium, Firefox and WebKit |
| `scripts/release-check.js` | Checks that the version, the CDN examples and the option tables agree before a release |
| `index.html`, `demo.js`, `demo.css` | Demo and documentation page with a settings panel driving `setOptions()` |
| `ja/index.html` | Japanese version of the page |
| `assets/`, `sitemap.xml` | Icons, the social preview image, and the sitemap for search engines |

---

## How to Run Locally

Open directly in your browser:
```bash
open index.html
```

Or serve locally with Python:
```bash
python3 -m http.server 8080
```
Open `http://localhost:8080` in your browser.

---

## Tests

```bash
npm install
npx playwright install chromium firefox webkit
npm test
```

`npm test` first checks that the version number, the CDN examples and their `integrity` values, and the option tables on both pages and in this file agree with the code, then runs the browser tests. After changing the version or either published file, `npm run release:sync` rewrites the version and the `integrity` values everywhere.

---

## License

[MIT](LICENSE)
