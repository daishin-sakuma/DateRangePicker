declare namespace createDateRangePicker {
  interface DateRange {
    start: Date | null;
    end: Date | null;
  }

  interface Options {
    /** Initial range. Default: `{ start: null, end: null }`. */
    range?: DateRange;
    /** Any CSS color for the selection; `null` keeps it monochrome. Default: `null`. */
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
    /** Corner radius in px; `20` or more makes days fully round. Default: `8`. */
    radius?: number;
    /** Show the calendar icon at the left of the trigger. Default: `true`. */
    showIcon?: boolean;
    /** `'auto'` follows the OS light/dark setting; `'light'` or `'dark'` pins it. Default: `'auto'`. */
    theme?: 'auto' | 'light' | 'dark';
    /** Called with the new range when it is committed. */
    onChange?: (range: DateRange) => void;
  }

  interface Picker {
    /** Opens the calendar. */
    open(): void;
    /** Closes the calendar; a selection in progress is cancelled. */
    close(): void;
    /** Returns a copy of the current range. */
    getRange(): DateRange;
    /** Updates any options, including `range`, and re-renders. */
    setOptions(options: Options): void;
    /** Removes the picker and its document listeners. */
    destroy(): void;
  }

  /** The default options. */
  const defaults: Readonly<Required<Options>>;
}

/** Turns `element` into a date range picker. */
declare function createDateRangePicker(
  element: HTMLElement,
  options?: createDateRangePicker.Options
): createDateRangePicker.Picker;

export = createDateRangePicker;
