/**
 * Date Range Picker — calendar with range preview, endpoint re-editing and keyboard navigation.
 *
 *   const picker = createDateRangePicker(element, { accentColor: '#2563eb', locale: 'ja' });
 *   picker.setOptions({ autoClose: true });
 */
const createDateRangePicker = (() => {
  const DEFAULTS = {
    range: { start: null, end: null },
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
    labels: {},          // Overrides for the interface text in LABELS.
    onChange: () => {}
  };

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

  // Heroicons (outline, 24px): https://heroicons.com
  const icon = (path, className = '') =>
    `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg>`;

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

  const h = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className, ...props });

  // ---------------------------------------------------------------------------
  // Picker instance
  // ---------------------------------------------------------------------------

  const create = (root, initialOptions = {}) => {
    let options = { ...DEFAULTS, ...initialOptions };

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
      range: options.range,
      viewMonth: monthIndex(options.range.start ?? new Date()), // First month shown.
      focusDate: null // Day that receives the single Tab stop.
    };

    let closeTimer = null;
    let leaveTimer = null;
    let openedByHover = false;

    const trigger = h('button', 'picker__trigger', { type: 'button', ariaHasPopup: 'dialog', ariaExpanded: 'false' });
    trigger.innerHTML = `${icon(ICONS.calendar, 'picker__icon')}<span class="picker__value"></span>${icon(ICONS.chevronDown, 'picker__chevron')}`;
    const triggerIcon = trigger.querySelector('.picker__icon');
    const valueText = trigger.querySelector('.picker__value');
    const panel = h('div', 'picker__panel', { role: 'dialog' });
    root.classList.add('picker');
    root.replaceChildren(trigger, panel);

    // -------------------------------------------------------------------------
    // Locale
    // -------------------------------------------------------------------------

    let locale; // Formatters and interface text for options.locale.

    const applyLocale = () => {
      const { language } = new Intl.Locale(options.locale);
      const formatter = (format) => new Intl.DateTimeFormat(options.locale, format);
      const weekday = formatter({ weekday: 'short' });

      locale = {
        labels: { ...LABELS.en, ...LABELS[language], ...options.labels },
        // The locale's own medium date, so a single day and a range are written the same way.
        date: formatter({ dateStyle: 'medium' }),
        month: formatter({ year: 'numeric', month: 'long' }),
        day: formatter({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
        // January 1, 2023 was a Sunday. English keeps its two-letter names: Su, Mo, Tu…
        weekdays: Array.from({ length: 7 }, (_, i) => {
          const name = weekday.format(new Date(2023, 0, 1 + i));
          return language === 'en' ? name.slice(0, 2) : name;
        })
      };

      root.lang = options.locale;
      panel.ariaLabel = locale.labels.calendar;
    };

    // English: "Nov 3, 2026" · "Nov 3 – 10, 2026" · "Nov 3 – Dec 10, 2026" · "Dec 30, 2026 – Jan 2, 2027"
    // Japanese: "2026/11/03" · "2026/11/03～2026/12/10"
    // Intl puts thin spaces around the dash; regular ones match the rest of the text.
    const formatRange = ({ start, end }) => {
      if (!start) return locale.labels.placeholder;
      if (!end) return `${locale.date.format(start)} –`;
      return locale.date.formatRange(start, end).replace(/\u2009/g, ' ');
    };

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

    const createNavButton = (step) => {
      const { icon: path } = NAV[step];
      const label = locale.labels[NAV[step].label];
      const button = h('button', 'month__nav', {
        type: 'button',
        title: label,
        ariaLabel: label,
        innerHTML: icon(path)
      });
      button.dataset.step = step;
      return button;
    };

    const createDay = (date, month, col) => {
      const label = h('span', 'day__label', { textContent: date.getDate() });

      if (date.getMonth() !== month) {
        const day = h('div', 'day day--outside', { ariaHidden: 'true' });
        day.append(label);
        return day;
      }

      const day = h('button', 'day', {
        type: 'button',
        tabIndex: -1,
        ariaLabel: locale.day.format(date)
      });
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
      header.append(
        createNavButton(-1),
        h('h2', 'month__title', { textContent: locale.month.format(first) }),
        createNavButton(1)
      );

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
        day.ariaPressed = String(!!startKey && key >= startKey && key <= endKey);
      }
    };

    // Roving tabindex: only one day is reachable with Tab; arrow keys move within the grid.
    const updateTabStop = () => {
      const target = [state.focusDate, state.range.start].find(isVisible) ?? monthStart(state.viewMonth);
      const key = toKey(target);
      for (const day of dayButtons()) day.tabIndex = day.dataset.date === key ? 0 : -1;
    };

    const render = () => {
      panel.replaceChildren(...Array.from({ length: options.months }, (_, i) => createMonth(state.viewMonth + i)));
      paintRange();
      updateTabStop();
    };

    const updateValue = () => {
      const text = formatRange(state.range);
      valueText.textContent = text;
      trigger.ariaLabel = `${locale.labels.dateRange}: ${text}`;
    };

    const applyAppearance = () => {
      root.style.colorScheme = options.theme === 'auto' ? '' : options.theme;
      root.style.setProperty('--radius', `${options.radius}px`);
      if (options.accentColor) root.style.setProperty('--accent', options.accentColor);
      else root.style.removeProperty('--accent');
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
      panel.classList.toggle('is-open', isOpen);
      trigger.ariaExpanded = String(isOpen);
    };

    const open = (focusCalendar = false) => {
      setOpen(true);
      if (state.range.start) state.viewMonth = monthIndex(state.range.start);
      state.focusDate = null;
      render();
      if (focusCalendar) panel.querySelector('.day[tabindex="0"]')?.focus();
    };

    const close = () => {
      setOpen(false);
      if (state.selecting) commit(state.savedRange);
      if (panel.contains(document.activeElement)) trigger.focus();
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

    const selectDate = (date) => {
      if (state.selecting) {
        // Clicking the edited endpoint again without moving away selects just that day.
        const single = isSameDay(date, state.editOrigin) && !state.pointerMoved;
        commit(single ? { start: date, end: date } : previewRange(date));
        options.onChange(state.range);
        if (options.autoClose) closeTimer = setTimeout(close, AUTO_CLOSE_MS);
        return;
      }

      const { start, end } = state.range;
      if (end && isSameDay(date, start)) {
        beginSelection(end, date);
      } else if (end && isSameDay(date, end)) {
        beginSelection(start, date);
      } else {
        beginSelection(date);
        state.range = { start: date, end: null };
        updateValue();
      }
      paintRange();
    };

    const previewTo = (date) => {
      if (!state.selecting || isSameDay(date, state.hoverDate)) return;
      if (state.editOrigin && !isSameDay(date, state.editOrigin)) state.pointerMoved = true;
      state.hoverDate = date;
      paintRange();
    };

    const moveFocus = (date) => {
      state.focusDate = date;
      if (isVisible(date)) {
        updateTabStop();
      } else {
        const offset = monthIndex(date) - state.viewMonth;
        showMonth(state.viewMonth + (offset < 0 ? offset : offset - (options.months - 1)));
      }
      panel.querySelector(`[data-date="${toKey(date)}"]`)?.focus();
    };

    const navigate = (button) => {
      const { step } = button.dataset;
      const hadFocus = button === document.activeElement;
      state.focusDate = null;
      showMonth(state.viewMonth + Number(step));

      // The re-render replaced the button; hand focus to the visible one with the same step.
      if (hadFocus) {
        [...panel.querySelectorAll(`.month__nav[data-step="${step}"]`)]
          .find((b) => b.checkVisibility({ visibilityProperty: true }))
          ?.focus();
      }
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
      const nav = e.target.closest('.month__nav');
      const day = dayFrom(e);
      if (nav) navigate(nav);
      else if (day) selectDate(fromKey(day.dataset.date));
    });

    panel.addEventListener('mouseover', (e) => {
      const day = dayFrom(e);
      if (day) previewTo(fromKey(day.dataset.date));
    });

    panel.addEventListener('mouseleave', () => {
      if (!state.selecting) return;
      state.hoverDate = state.editOrigin;
      paintRange();
    });

    panel.addEventListener('focusin', (e) => {
      const day = dayFrom(e);
      if (!day) return;
      const date = fromKey(day.dataset.date);
      state.focusDate = date;
      updateTabStop();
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

    const onDocumentKeydown = (e) => {
      if (e.key === 'Escape' && state.isOpen) {
        e.preventDefault();
        close();
      }
    };

    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onDocumentKeydown);

    applyLocale();
    applyAppearance();
    render();
    updateValue();

    return {
      open: () => open(),
      close,
      getRange: () => ({ ...state.range }),
      setOptions(next) {
        options = { ...options, ...next };
        if (next.range) Object.assign(state, IDLE, { range: next.range });
        if ('locale' in next || 'labels' in next) applyLocale();
        applyAppearance();
        render();
        updateValue();
      },
      // Removes the picker and its document listeners, e.g. when a framework unmounts the element.
      destroy() {
        clearTimeout(closeTimer);
        clearTimeout(leaveTimer);
        document.removeEventListener('click', onDocumentClick);
        document.removeEventListener('keydown', onDocumentKeydown);
        root.replaceChildren();
        root.classList.remove('picker');
        root.removeAttribute('lang');
        root.style.colorScheme = '';
        root.style.removeProperty('--radius');
        root.style.removeProperty('--accent');
      }
    };
  };

  create.defaults = Object.freeze({ ...DEFAULTS });
  return create;
})();

// Loaded with a <script> tag, createDateRangePicker is a global; bundlers and Node get it as the module.
if (typeof module === 'object' && module.exports) module.exports = createDateRangePicker;
