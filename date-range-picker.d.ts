declare namespace createDateRangePicker {
  /** A range as the picker holds it: empty, a start waiting for its end, or complete. */
  interface DateRange {
    start: Date | null;
    end: Date | null;
  }

  /** A complete range, as `onChange` receives it. A single day has the same day at both ends. */
  interface CommittedRange extends DateRange {
    start: Date;
    end: Date;
  }

  /** Interface text. English and Japanese are built in; pass these to translate other languages. */
  interface Labels {
    /** Trigger text while no range is selected. Default: `'Select date range'`. */
    placeholder: string;
    /** Spoken before the range on the trigger. Default: `'Date range'`. */
    dateRange: string;
    /** Name of the calendar dialog. Default: `'Calendar'`. */
    calendar: string;
    /** Name of the `<` button. Default: `'Previous month'`. */
    previousMonth: string;
    /** Name of the `>` button. Default: `'Next month'`. */
    nextMonth: string;
  }

  interface Options {
    /**
     * The selected range. Default: `{ start: null, end: null }`.
     *
     * The dates are copied, keeping the year, month and day and dropping the time, and put in order.
     * A date given alone, as either end, is a start waiting for its end. Years 1000 to 9999.
     */
    range?: Readonly<DateRange>;
    /** Any CSS color for the selection; `null`, or a value that is not a color, keeps it monochrome. Default: `null`. */
    accentColor?: string | null;
    /** Open the dropdown when the mouse moves onto the trigger. Default: `false`. */
    openOnHover?: boolean;
    /** Close the dropdown when the mouse leaves the trigger and calendar. Default: `false`. */
    closeOnLeave?: boolean;
    /** Close the dropdown once a range is committed. Default: `false`. */
    autoClose?: boolean;
    /** Months shown side by side. Default: `2`. */
    months?: 1 | 2;
    /** First day of the week: `0` = Sunday, `1` = Monday. Default: `0`. */
    weekStartsOn?: 0 | 1;
    /** Corner radius in px, `0` or more; `20` or more makes days fully round. Default: `8`. */
    radius?: number;
    /** Show the calendar icon at the left of the trigger. Default: `true`. */
    showIcon?: boolean;
    /** `'auto'` follows the OS light/dark setting; `'light'` or `'dark'` pins it. Default: `'auto'`. */
    theme?: 'auto' | 'light' | 'dark';
    /**
     * Language tag for month names, weekdays and the date format, such as `'ja'` or `'fr'`. Default: `'en-US'`.
     *
     * The calendar is always Gregorian and laid out left to right.
     */
    locale?: string;
    /** Overrides for the interface text. Default: `{}`. */
    labels?: Readonly<Partial<Labels>>;
    /**
     * Called with the new range when it is committed. The range is a copy: changing it does not change the picker.
     * Not called when a selection is cancelled or when `setOptions` sets the range.
     */
    onChange?: (range: CommittedRange) => void;
  }

  interface Picker {
    /** Opens the calendar. */
    open(): void;
    /** Closes the calendar; a selection in progress is cancelled. */
    close(): void;
    /** Returns a copy of the current range, with each date at midnight local time. */
    getRange(): DateRange;
    /**
     * Updates any options, including `range` and `locale`. Options left out, or `undefined`, keep their value.
     *
     * @throws {TypeError | RangeError} if a value is not valid. Nothing changes in that case.
     */
    setOptions(options?: Options): void;
    /** Removes the picker and its document listeners, and puts the element back as it was. */
    destroy(): void;
  }

  /** The default options. Frozen: copy them to change them. */
  const defaults: Readonly<Required<Omit<Options, 'range' | 'labels'>>> & {
    readonly range: Readonly<DateRange>;
    readonly labels: Readonly<Partial<Labels>>;
  };
}

/**
 * Turns `element` into a date range picker. The element's content is replaced until `destroy()`.
 * Creating a picker on an element that already has one replaces the earlier picker.
 *
 * @throws {TypeError | RangeError} if `element` is not an element or an option is not valid. The page is left untouched.
 */
declare function createDateRangePicker(
  element: HTMLElement,
  options?: createDateRangePicker.Options
): createDateRangePicker.Picker;

export = createDateRangePicker;
