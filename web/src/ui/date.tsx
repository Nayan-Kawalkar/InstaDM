import { Button as AriaButton, Calendar, CalendarCell, CalendarGrid, CalendarGridBody, CalendarGridHeader, CalendarHeaderCell, DateInput, DatePicker, DateSegment, Dialog, Group, Heading, Label, Popover, type DateValue } from "react-aria-components";
import type { ZonedDateTime } from "@internationalized/date";
import { RiArrowLeftSLine, RiArrowRightSLine, RiCalendarLine } from "@remixicon/react";
import { cx, ring } from "./cx";
import { labelClass } from "./fields";
import { popClass } from "./overlays";

const step = cx("grid size-8 cursor-pointer place-items-center rounded-md text-fg-2 data-hovered:bg-hover data-disabled:opacity-40", ring);

export function DateTimePicker({ label, value, onChange, minValue }: { label: string; value: ZonedDateTime | null; onChange: (v: ZonedDateTime | null) => void; minValue: DateValue }) {
  return (
    <DatePicker granularity="minute" hourCycle={12} hideTimeZone value={value} minValue={minValue as ZonedDateTime} onChange={onChange} className="flex flex-col gap-1.5">
      <Label className={labelClass}>{label}</Label>
      <Group className="flex h-9 items-center rounded-md bg-surface ps-2 pe-1 ring-1 ring-line-strong ring-inset data-focus-within:ring-2 data-focus-within:ring-accent data-invalid:ring-bad sm:max-w-80">
        <DateInput className="flex flex-1">{(s) => <DateSegment segment={s} className="rounded-sm px-0.5 tabular-nums outline-none data-focused:bg-accent data-focused:text-white data-placeholder:text-fg-2 data-focused:data-placeholder:text-white" />}</DateInput>
        <AriaButton className={cx("grid size-7 cursor-pointer place-items-center rounded-sm text-fg-2 data-hovered:bg-hover", ring)}><RiCalendarLine aria-hidden className="size-4" /></AriaButton>
      </Group>
      <Popover offset={6} className={cx(popClass, "p-3")}>
        <Dialog className="outline-none">
          <Calendar firstDayOfWeek="mon">
            <div className="mb-2 flex items-center gap-1"><Heading className="flex-1 ps-2 font-display text-lg font-semibold" /><AriaButton slot="previous" className={step}><RiArrowLeftSLine aria-hidden className="size-4" /></AriaButton><AriaButton slot="next" className={step}><RiArrowRightSLine aria-hidden className="size-4" /></AriaButton></div>
            <CalendarGrid>
              <CalendarGridHeader>{(d) => <CalendarHeaderCell className="size-9 text-xs font-normal text-fg-2">{d}</CalendarHeaderCell>}</CalendarGridHeader>
              <CalendarGridBody>{(d) => <CalendarCell date={d} className={cx("grid size-9 cursor-pointer place-items-center rounded-full tabular-nums data-disabled:cursor-default data-disabled:text-fg-3 data-hovered:bg-hover data-outside-month:hidden data-selected:bg-accent data-selected:text-white data-unavailable:text-fg-3", ring)} />}</CalendarGridBody>
            </CalendarGrid>
          </Calendar>
        </Dialog>
      </Popover>
    </DatePicker>
  );
}
