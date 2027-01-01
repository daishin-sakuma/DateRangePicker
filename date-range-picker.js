/**
 * Date Range Picker — calendar with range preview, endpoint re-editing and keyboard navigation.
 *
 *   const picker = createDateRangePicker(element, { accentColor: '#2563eb', locale: 'ja' });
 *   picker.setOptions({ autoClose: true });
 */
const createDateRangePicker = (() => {
  // Frozen all the way down: every picker starts from these, so none of them may change.
  const DEFAULTS = Object.freeze({
    range: Object.freeze({ start: null, end: null }),
    accentColor: null,   // Any CSS color for the selection; null keeps it monochrome.
    autoClose: false,    // Close the dropdown once the second click commits a range.
    openOnHover: false,  // Open the dropdown when the mouse moves onto the trigger.
    closeOnLeave: false, // Close the dropdown when the mouse leaves the trigger and calendar.
    months: 2,           // Months shown side by side: 1 or 2.
    weekStartsOn: 0,     // 0 = Sunday, 1 = Monday.
    radius: 8,           // Corner radius in px; 20+ makes days fully round.
    theme: 'auto',       // 'auto' follows the OS setting; 'light' or 'dark' pins it.
    showIcon: true,      // Show the calendar icon at the left of the trigger.
    locale: 'en-US',     // Language tag for month names, weekdays and the date format.
    labels: Object.freeze({}), // Overrides for the interface text in LABELS.
    onChange: () => {}
  });

  // Interface text by language. Other languages start from English; the labels option translates them.
  const LABELS = {
    en: {
      placeholder: 'Select date range',
      dateRange: 'Date range',
      calendar: 'Calendar',
      previousMonth: 'Previous month',
      nextMonth: 'Next month'
    },
    ja: {
      placeholder: '日付範囲を選択',
      dateRange: '日付範囲',
      calendar: 'カレンダー',
      previousMonth: '前の月',
      nextMonth: '次の月'
    }
  };

  const AUTO_CLOSE_MS = 250;
  const LEAVE_CLOSE_MS = 200; // Lets the mouse cross the gap between trigger and calendar.
  const MIN_YEAR = 1000;      // Four-digit years keep the date keys below sortable.
  const MAX_YEAR = 9999;
  const MIN_MONTH = MIN_YEAR * 12;
  const MAX_MONTH = MAX_YEAR * 12 + 11;

  // Heroicons (outline, 24px): https://heroicons.com
  const ICONS = {
    calendar: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5',
    chevronDown: 'm19.5 8.25-7.5 7.5-7.5-7.5',
    chevronLeft: 'M15.75 19.5 8.25 12l7.5-7.5',
    chevronRight: 'm8.25 4.5 7.5 7.5-7.5 7.5'
  };

  const NAV = {
    [-1]: { label: 'previousMonth', icon: ICONS.chevronLeft },
    [1]: { label: 'nextMonth', icon: ICONS.chevronRight }
  };

  // ---------------------------------------------------------------------------
  // Elements
  // ---------------------------------------------------------------------------

  const h = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className, ...props });

  const svg = (tag, attributes) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
  };

  // Built node by node, not from an HTML string, so pages that enforce Trusted Types can use the picker.
  const icon = (d, className = '') => {
    const element = svg('svg', { class: className, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'aria-hidden': 'true' });
    element.append(svg('path', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d }));
    return element;
  };

  // ---------------------------------------------------------------------------
  // Dates
  // ---------------------------------------------------------------------------

  const pad = (n) => String(n).padStart(2, '0');

  // "YYYY-MM-DD" keys sort chronologically, so ranges can be compared as strings.
  const toKey = (d) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '');

  const fromKey = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const isSameDay = (a, b) => !!a && !!b && toKey(a) === toKey(b);

  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  // Keeps the day of month, clamped to the target month's length.
  const addMonths = (d, n) => {
    const lastDay = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), lastDay));
  };

  const monthIndex = (d) => d.getFullYear() * 12 + d.getMonth();
  const monthStart = (index) => new Date(Math.floor(index / 12), index % 12, 1);

  const orderedRange = (a, b) => (toKey(a) <= toKey(b) ? { start: a, end: b } : { start: b, end: a });

  // A new Date at local midnight. Dates are copied wherever they enter or leave the picker,
  // so nothing outside can change its state by mutating one.
  const copyDay = (d) => d && new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const copyRange = ({ start, end }) => ({ start: copyDay(start), end: copyDay(end) });

  // ---------------------------------------------------------------------------
  // Options
  // ---------------------------------------------------------------------------

  const fail = (ErrorType, message) => {
    throw new ErrorType(`createDateRangePicker: ${message}`);
  };

  const VALID = {
    accentColor: [(v) => v === null || typeof v === 'string', 'a CSS color or null'],
    months: [(v) => v === 1 || v === 2, '1 or 2'],
    weekStartsOn: [(v) => v === 0 || v === 1, '0 or 1'],
    radius: [(v) => Number.isFinite(v) && v >= 0, 'a number of pixels, 0 or more'],
    theme: [(v) => ['auto', 'light', 'dark'].includes(v), "'auto', 'light' or 'dark'"],
    locale: [(v) => typeof v === 'string', 'a language tag such as "en-US"'],
    labels: [(v) => v !== null && typeof v === 'object', 'an object'],
    onChange: [(v) => typeof v === 'function', 'a function']
  };

  // Merges `next` over `current` and checks the result. Options left undefined keep their current value.
  const mergeOptions = (current, next) => {
    if (next != null && typeof next !== 'object') fail(TypeError, 'options must be an object');
    const options = { ...current };
    for (const [key, value] of Object.entries(next ?? {})) {
      if (value !== undefined && key !== 'range') options[key] = value;
    }
    for (const [key, [isValid, expected]] of Object.entries(VALID)) {
      if (!isValid(options[key])) fail(TypeError, `${key} must be ${expected}`);
    }
    return options;
  };

  const checkedDay = (value, name) => {
    if (value == null) return null;
    const isDate = Object.prototype.toString.call(value) === '[object Date]';
    if (!isDate || Number.isNaN(value.getTime())) fail(TypeError, `range.${name} must be a valid Date or null`);
    const year = value.getFullYear();
    if (year < MIN_YEAR || year > MAX_YEAR) fail(RangeError, `range.${name} must be in the years ${MIN_YEAR} to ${MAX_YEAR}`);
    return copyDay(value);
  };

  // Copies the dates and puts them in order. A date given alone, as either end, becomes the start.
  const checkedRange = (range) => {
    if (range === null || typeof range !== 'object') fail(TypeError, 'range must be an object with start and end');
    const start = checkedDay(range.start, 'start');
    const end = checkedDay(range.end, 'end');
    return start && end ? orderedRange(start, end) : { start: start ?? end, end: null };
  };

  // Formatters and interface text for a locale. Throws a RangeError for a tag Intl does not accept.
  const createLocale = ({ locale, labels }) => {
    const { language } = new Intl.Locale(locale);
    // Days are laid out by Gregorian months, so every formatter uses that calendar whatever the tag asks for.
    const formatter = (format) => new Intl.DateTimeFormat(locale, { calendar: 'gregory', ...format });
    const weekday = formatter({ weekday: 'short' });
    const dayNumber = new Intl.NumberFormat(locale, { useGrouping: false });

    return {
      labels: { ...LABELS.en, ...LABELS[language], ...labels },
      // The locale's own medium date, so a single day and a range are written the same way.
      date: formatter({ dateStyle: 'medium' }),
      month: formatter({ year: 'numeric', month: 'long' }),
      day: formatter({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      // Day cells use the locale's digits, like the dates read out for them.
      dayNumber: (date) => dayNumber.format(date.getDate()),
      // January 1, 2023 was a Sunday. English keeps its two-letter names: Su, Mo, Tu…
      weekdays: Array.from({ length: 7 }, (_, i) => {
        const name = weekday.format(new Date(2023, 0, 1 + i));
        return language === 'en' ? name.slice(0, 2) : name;
      })
    };
  };

  // ---------------------------------------------------------------------------
  // Picker instance
  // ---------------------------------------------------------------------------

  const pickers = new WeakMap(); // Element → its picker, so creating a second one replaces the first.

  const create = (root, initialOptions) => {
    // Everything that can throw runs first, so a bad argument leaves the page untouched.
    if (root?.nodeType !== 1) fail(TypeError, 'the first argument must be an element');
    let options = mergeOptions(DEFAULTS, initialOptions);
    let locale = createLocale(options);
    const initialRange = checkedRange(initialOptions?.range ?? DEFAULTS.range);

    pickers.get(root)?.destroy();

    // What destroy() puts back.
    const original = {
      children: [...root.childNodes],
      hadClass: root.classList.contains('picker'),
      lang: root.getAttribute('lang'),
      colorScheme: root.style.colorScheme,
      radius: root.style.getPropertyValue('--radius'),
      accent: root.style.getPropertyValue('--accent')
    };

    const IDLE = {
      selecting: false,
      anchor: null,       // Fixed end of the range; the other end follows the pointer.
      editOrigin: null,   // Endpoint being re-edited, or null for a new range.
      savedRange: null,   // Restored when the selection is cancelled.
      pointerMoved: false,
      hoverDate: null
    };

    const state = {
      ...IDLE,
      isOpen: false,
      range: initialRange,
      viewMonth: monthIndex(initialRange.start ?? new Date()), // First month shown.
      focusDate: null // Day that receives the single Tab stop.
    };

    let closeTimer = null;
    let leaveTimer = null;
    let openedByHover = false;
    let destroyed = false;

    const trigger = h('button', 'picker__trigger', { type: 'button', ariaHasPopup: 'dialog', ariaExpanded: 'false' });
    const triggerIcon = icon(ICONS.calendar, 'picker__icon');
    const valueText = h('span', 'picker__value');
    trigger.append(triggerIcon, valueText, icon(ICONS.chevronDown, 'picker__chevron'));

    // The two month buttons stay in place while the months between them are rebuilt.
    const navButtons = [-1, 1].map((step) => {
      const button = h('button', 'picker__nav', { type: 'button' });
      button.dataset.step = step;
      button.append(icon(NAV[step].icon));
      return button;
    });

    // Inert while closed: nothing inside can be focused or clicked.
    const panel = h('div', 'picker__panel', { role: 'dialog', inert: true });
    panel.append(...navButtons);

    // Weekday column of a date (0–6), relative to the configured first day of the week.
    const column = (d) => (d.getDay() - options.weekStartsOn + 7) % 7;

    // Two consecutive days on the same calendar row render as one merged pill.
    const isConnected = ({ start, end }) =>
      !!start && !!end && isSameDay(addDays(start, 1), end) && column(start) !== 6 && start.getMonth() === end.getMonth();

    const isVisible = (d) => {
      const offset = d ? monthIndex(d) - state.viewMonth : -1;
      return offset >= 0 && offset < options.months;
    };

    // -------------------------------------------------------------------------
    // Rendering
    // -------------------------------------------------------------------------

    const createDay = (date, month, col) => {
      const label = h('span', 'day__label', { textContent: locale.dayNumber(date) });

      if (date.getMonth() !== month) {
        const day = h('div', 'day day--outside', { ariaHidden: 'true' });
        day.append(label);
        return day;
      }

      const day = h('button', 'day', { type: 'button', tabIndex: -1, ariaLabel: locale.day.format(date) });
      day.dataset.date = toKey(date);
      day.classList.toggle('day--edge-start', col === 0 || date.getDate() === 1);
      day.classList.toggle('day--edge-end', col === 6 || addDays(date, 1).getMonth() !== month);
      day.append(label);
      return day;
    };

    const createMonth = (index) => {
      const first = monthStart(index);
      const offset = column(first);
      const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      const slots = offset + daysInMonth > 35 ? 42 : 35;

      const header = h('div', 'month__header');
      header.append(h('h2', 'month__title', { textContent: locale.month.format(first) }));

      const weekdays = h('div', 'month__weekdays');
      weekdays.append(...Array.from({ length: 7 }, (_, i) =>
        h('span', 'month__weekday', { textContent: locale.weekdays[(i + options.weekStartsOn) % 7] })
      ));

      const days = h('div', 'month__days');
      days.append(...Array.from({ length: slots }, (_, i) =>
        createDay(addDays(first, i - offset), first.getMonth(), i % 7)
      ));

      const month = h('section', 'month');
      month.append(header, weekdays, days);
      return month;
    };

    const dayButtons = () => panel.querySelectorAll('.day[data-date]');
    const tabStop = () => panel.querySelector('.day[tabindex="0"]');

    // Hovering the endpoint being re-edited keeps the saved range on screen.
    const previewRange = (date) =>
      isSameDay(date, state.editOrigin) ? state.savedRange : orderedRange(state.anchor, date);

    const paintRange = () => {
      const range = state.selecting && state.hoverDate ? previewRange(state.hoverDate) : state.range;
      const startKey = toKey(range.start);
      const endKey = toKey(range.end) || startKey;
      const single = startKey === endKey;
      const connected = isConnected(range);
      const editable = !state.selecting && state.range.end ? [toKey(state.range.start), toKey(state.range.end)] : [];

      // aria-pressed follows what is selected, not the preview under the pointer.
      const selectedStart = toKey(state.range.start);
      const selectedEnd = toKey(state.range.end) || selectedStart;

      for (const day of dayButtons()) {
        const key = day.dataset.date;
        const isStart = key === startKey;
        const isEnd = key === endKey;
        day.classList.toggle('is-single', single && isStart);
        day.classList.toggle('is-start', !single && isStart);
        day.classList.toggle('is-end', !single && isEnd);
        day.classList.toggle('is-between', key > startKey && key < endKey);
        day.classList.toggle('is-connected', connected && (isStart || isEnd));
        day.classList.toggle('is-editable', editable.includes(key));
        day.ariaPressed = String(!!selectedStart && key >= selectedStart && key <= selectedEnd);
      }
    };

    // Roving tabindex: only one day is reachable with Tab; arrow keys move within the grid.
    const updateTabStop = () => {
      const target = [state.focusDate, state.range.start].find(isVisible) ?? monthStart(state.viewMonth);
      const key = toKey(target);
      for (const day of dayButtons()) day.tabIndex = day.dataset.date === key ? 0 : -1;
    };

    const render = () => {
      // The months on screen never leave the supported years.
      state.viewMonth = Math.min(Math.max(state.viewMonth, MIN_MONTH), MAX_MONTH - (options.months - 1));
      // The days are replaced, so focus on one of them moves to the new tab stop instead of being lost.
      const hadFocus = panel.contains(document.activeElement) && !navButtons.includes(document.activeElement);
      for (const month of panel.querySelectorAll('.month')) month.remove();
      panel.append(...Array.from({ length: options.months }, (_, i) => createMonth(state.viewMonth + i)));
      paintRange();
      updateTabStop();
      if (hadFocus) tabStop().focus();
    };

    // "Nov 3, 2026" · "Nov 3 – 10, 2026" · "Nov 3 – Dec 10, 2026" in English, "2026/11/03～2026/12/10" in Japanese.
    // Intl puts thin spaces around the dash; regular ones match the rest of the text.
    const formatRange = ({ start, end }) => {
      if (!start) return locale.labels.placeholder;
      if (!end) return `${locale.date.format(start)} –`;
      return locale.date.formatRange(start, end).replace(/\u2009/g, ' ');
    };

    const updateValue = () => {
      const text = formatRange(state.range);
      valueText.textContent = text;
      trigger.ariaLabel = `${locale.labels.dateRange}: ${text}`;
    };

    const applyLabels = () => {
      root.lang = options.locale;
      panel.ariaLabel = locale.labels.calendar;
      for (const button of navButtons) {
        const label = locale.labels[NAV[button.dataset.step].label];
        Object.assign(button, { title: label, ariaLabel: label });
      }
    };

    const setStyle = (property, value) => {
      if (value) root.style.setProperty(property, value);
      else root.style.removeProperty(property);
    };

    const applyAppearance = () => {
      root.style.colorScheme = options.theme === 'auto' ? '' : options.theme;
      setStyle('--radius', `${options.radius}px`);
      // Anything that is not a color falls back to the monochrome default.
      setStyle('--accent', options.accentColor && CSS.supports('color', options.accentColor) ? options.accentColor : '');
      triggerIcon.style.display = options.showIcon ? '' : 'none';
    };

    const showMonth = (index) => {
      state.viewMonth = index;
      render();
    };

    // -------------------------------------------------------------------------
    // Open / close
    // -------------------------------------------------------------------------

    const setOpen = (isOpen) => {
      clearTimeout(closeTimer);
      clearTimeout(leaveTimer);
      openedByHover = false;
      state.isOpen = isOpen;
      panel.inert = !isOpen;
      panel.classList.toggle('is-open', isOpen);
      trigger.ariaExpanded = String(isOpen);
    };

    const open = (focusCalendar = false) => {
      if (destroyed) return;
      setOpen(true);
      if (state.range.start) state.viewMonth = monthIndex(state.range.start);
      state.focusDate = null;
      render();
      if (focusCalendar) tabStop().focus();
    };

    const close = () => {
      if (destroyed) return;
      // Focus moves out before the panel turns inert, or the browser would drop it on <body>.
      if (panel.contains(document.activeElement)) trigger.focus();
      setOpen(false);
      if (state.selecting) commit(state.savedRange);
    };

    // -------------------------------------------------------------------------
    // Selection
    // -------------------------------------------------------------------------

    const beginSelection = (anchor, editOrigin = null) => {
      clearTimeout(closeTimer);
      Object.assign(state, {
        selecting: true,
        anchor,
        editOrigin,
        savedRange: state.range,
        pointerMoved: false,
        hoverDate: editOrigin
      });
    };

    const commit = (range) => {
      Object.assign(state, IDLE, { range });
      paintRange();
      updateValue();
    };

    const notify = () => {
      // The close is scheduled first, so onChange can still cancel it: by reopening the picker,
      // turning autoClose off, or destroying it.
      if (options.autoClose) closeTimer = setTimeout(close, AUTO_CLOSE_MS);
      options.onChange(copyRange(state.range));
    };

    const selectDate = (date) => {
      if (state.selecting) {
        const onOrigin = isSameDay(date, state.editOrigin);
        // Back on the endpoint being re-edited after moving away: the edit is cancelled, and nothing changed.
        if (onOrigin && state.pointerMoved) {
          commit(state.savedRange);
          return;
        }
        // Clicking that endpoint again without moving away selects just that day.
        commit(onOrigin ? { start: date, end: copyDay(date) } : orderedRange(state.anchor, date));
        notify();
        return;
      }

      const { start, end } = state.range;
      if (start && !end) {
        // A range that only has a start is waiting for its end.
        beginSelection(start);
        selectDate(date);
        return;
      }

      if (isSameDay(date, start)) {
        beginSelection(end, date);
      } else if (isSameDay(date, end)) {
        beginSelection(start, date);
      } else {
        beginSelection(date);
        state.range = { start: date, end: null };
        updateValue();
      }
      paintRange();
    };

    // Leaving the endpoint being re-edited, for another day or for anywhere else, counts as moving away.
    const trackMove = (date) => {
      if (state.editOrigin && !isSameDay(date, state.editOrigin)) state.pointerMoved = true;
    };

    const previewTo = (date) => {
      if (!state.selecting || isSameDay(date, state.hoverDate)) return;
      state.hoverDate = date;
      paintRange();
    };

    const moveFocus = (date) => {
      if (monthIndex(date) < MIN_MONTH || monthIndex(date) > MAX_MONTH) return;
      state.focusDate = date;
      if (isVisible(date)) {
        updateTabStop();
      } else {
        const offset = monthIndex(date) - state.viewMonth;
        showMonth(state.viewMonth + (offset < 0 ? offset : offset - (options.months - 1)));
      }
      tabStop().focus();
    };

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    const KEY_MOVES = {
      ArrowLeft: (d) => addDays(d, -1),
      ArrowRight: (d) => addDays(d, 1),
      ArrowUp: (d) => addDays(d, -7),
      ArrowDown: (d) => addDays(d, 7),
      Home: (d) => addDays(d, -column(d)),
      End: (d) => addDays(d, 6 - column(d)),
      PageUp: (d) => addMonths(d, -1),
      PageDown: (d) => addMonths(d, 1)
    };

    const dayFrom = (e) => e.target.closest('.day[data-date]');

    panel.addEventListener('click', (e) => {
      const nav = e.target.closest('.picker__nav');
      const day = dayFrom(e);
      if (nav) {
        state.focusDate = null;
        showMonth(state.viewMonth + Number(nav.dataset.step));
      } else if (day) {
        selectDate(fromKey(day.dataset.date));
      }
    });

    panel.addEventListener('mouseover', (e) => {
      const day = dayFrom(e);
      const date = day && fromKey(day.dataset.date);
      trackMove(date);
      if (date) previewTo(date);
    });

    panel.addEventListener('mouseleave', () => {
      if (!state.selecting) return;
      trackMove(null);
      state.hoverDate = state.editOrigin;
      paintRange();
    });

    panel.addEventListener('focusin', (e) => {
      const day = dayFrom(e);
      if (!day) return;
      const date = fromKey(day.dataset.date);
      state.focusDate = date;
      updateTabStop();
      trackMove(date);
      previewTo(date);
    });

    panel.addEventListener('keydown', (e) => {
      const day = dayFrom(e);
      const move = KEY_MOVES[e.key];
      if (!day || !move) return;
      e.preventDefault();
      moveFocus(move(fromKey(day.dataset.date)));
    });

    trigger.addEventListener('click', (e) => {
      // The click that follows a hover-open would otherwise shut the dropdown right away.
      if (openedByHover) {
        openedByHover = false;
        return;
      }
      // detail === 0 means the click came from the keyboard, so focus moves into the calendar.
      if (state.isOpen) close();
      else open(e.detail === 0);
    });

    for (const area of [trigger, panel]) {
      area.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(leaveTimer);
        if (area === trigger && options.openOnHover && !state.isOpen) {
          open();
          openedByHover = true;
        }
      });

      area.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (area === trigger) openedByHover = false;
        if (options.closeOnLeave && state.isOpen) leaveTimer = setTimeout(close, LEAVE_CLOSE_MS);
      });
    }

    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && !state.isOpen) {
        e.preventDefault();
        open(true);
      }
    });

    // Checks the trigger and panel, not the root, whose box also covers the empty space beside the trigger.
    // composedPath() still contains nodes that a re-render removed during this click.
    const onDocumentClick = (e) => {
      const path = e.composedPath();
      if (state.isOpen && !path.includes(trigger) && !path.includes(panel)) close();
    };

    // Escape belongs to whatever has focus. With another picker, dialog or field focused, this one stays open.
    const onDocumentKeydown = (e) => {
      if (e.key !== 'Escape' || !state.isOpen) return;
      const focused = root.getRootNode().activeElement;
      if (focused && focused !== document.body && !root.contains(focused)) return;
      e.preventDefault();
      close();
    };

    const picker = {
      open: () => open(),
      close,
      getRange: () => copyRange(state.range),
      setOptions(next) {
        if (destroyed) return;

        // As in create(): checked in full before anything changes, so a bad value leaves the picker as it was.
        const merged = mergeOptions(options, next);
        const changed = (...keys) => keys.some((key) => merged[key] !== options[key]);
        const nextLocale = changed('locale', 'labels') ? createLocale(merged) : locale;
        const range = next?.range == null ? null : checkedRange(next.range);
        const rebuild = !!range || nextLocale !== locale || changed('months', 'weekStartsOn');

        options = merged;
        locale = nextLocale;
        if (!options.autoClose) clearTimeout(closeTimer);
        if (!options.closeOnLeave) clearTimeout(leaveTimer);

        if (range) {
          Object.assign(state, IDLE, { range });
          // A range outside the months on screen brings its start into view.
          if (range.start && !isVisible(range.start)) {
            state.viewMonth = monthIndex(range.start);
            state.focusDate = null;
          }
        }

        applyLabels();
        applyAppearance();
        // Colors, radius and behavior leave the days alone; only what changes them rebuilds the months.
        if (rebuild) render();
        updateValue();
      },
      // Removes the picker and its document listeners, e.g. when a framework unmounts the element.
      destroy() {
        if (destroyed) return;
        destroyed = true;
        clearTimeout(closeTimer);
        clearTimeout(leaveTimer);
        document.removeEventListener('click', onDocumentClick);
        document.removeEventListener('keydown', onDocumentKeydown);
        pickers.delete(root);

        root.replaceChildren(...original.children);
        if (!original.hadClass) root.classList.remove('picker');
        if (original.lang === null) root.removeAttribute('lang');
        else root.lang = original.lang;
        root.style.colorScheme = original.colorScheme;
        setStyle('--radius', original.radius);
        setStyle('--accent', original.accent);
      }
    };

    root.classList.add('picker');
    root.replaceChildren(trigger, panel);
    applyLabels();
    applyAppearance();
    render();
    updateValue();

    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onDocumentKeydown);
    pickers.set(root, picker);
    return picker;
  };

  create.defaults = DEFAULTS;
  return create;
})();

// Loaded with a <script> tag, createDateRangePicker is a global; bundlers and Node get it as the module.
if (typeof module === 'object' && module.exports) module.exports = createDateRangePicker;
