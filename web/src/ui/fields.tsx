import { useId, useLayoutEffect, useRef, useState, type HTMLInputTypeAttribute, type KeyboardEvent, type ReactNode } from "react";
import { Button as AriaButton, CheckboxButton, CheckboxField, CheckboxGroup as AriaCheckboxGroup, FieldError, Input as AriaInput, Label, RadioButton, RadioField, RadioGroup as AriaRadioGroup, SearchField as AriaSearch, Switch as AriaSwitch, Tag as AriaTag, TagGroup as AriaTagGroup, TagList, Text, TextArea, TextField, ToggleButton, ToggleButtonGroup, type CheckboxGroupProps, type Key, type TextFieldProps } from "react-aria-components";
import { RiCheckLine, RiCloseLine, RiEyeLine, RiEyeOffLine, RiSearchLine } from "@remixicon/react";
import { cx, ring } from "./cx";

export const labelClass = "text-sm font-medium text-fg";
export const hintClass = "text-xs text-fg-2";
export const boxClass = "w-full min-w-0 rounded-md bg-surface text-base text-fg ring-1 ring-line-strong ring-inset outline-none transition-shadow placeholder:text-fg-3 data-hovered:ring-fg-3 data-focused:ring-2 data-focused:ring-accent data-invalid:ring-bad data-disabled:opacity-50";

interface FieldProps extends Omit<TextFieldProps, "className" | "children"> {
  label?: string;
  hint?: string;
  errorMessage?: string;
  placeholder?: string;
  className?: string;
}

function Field({ label, hint, errorMessage, className, children, ...props }: FieldProps & { children: ReactNode }) {
  return (
    <TextField {...props} className={cx("flex flex-col gap-1.5", className)}>
      {label && <Label className={labelClass}>{label}</Label>}
      {children}
      {hint && !props.isInvalid && <Text slot="description" className={hintClass}>{hint}</Text>}
      <FieldError className="text-sm text-bad">{errorMessage}</FieldError>
    </TextField>
  );
}

export function Input({ placeholder, onKeyDown, ...props }: Omit<FieldProps, "onKeyDown"> & { onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void }) {
  return <Field {...props}><AriaInput placeholder={placeholder} onKeyDown={onKeyDown} className={cx(boxClass, "h-9 px-3")} /></Field>;
}

export function PasswordField({ placeholder, ...props }: FieldProps) {
  const [shown, setShown] = useState(false);
  const type: HTMLInputTypeAttribute = shown ? "text" : "password";
  return (
    <Field {...props} type={type}>
      <div className="relative">
        <AriaInput placeholder={placeholder} className={cx(boxClass, "h-9 ps-3 pe-10")} />
        <AriaButton aria-label={shown ? "Hide password" : "Show password"} onPress={() => setShown(!shown)} className={cx("absolute inset-y-1 end-1 grid w-8 cursor-pointer place-items-center rounded-sm text-fg-2 data-hovered:bg-hover data-hovered:text-fg", ring)}>
          {shown ? <RiEyeOffLine aria-hidden className="size-4" /> : <RiEyeLine aria-hidden className="size-4" />}
        </AriaButton>
      </div>
    </Field>
  );
}

/** Grows with its text. */
export function Textarea({ placeholder, rows = 3, showCount, ...props }: FieldProps & { rows?: number; showCount?: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const { value = "", maxLength } = props;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <Field {...props} hint={showCount && maxLength ? `${value.length.toLocaleString()} of ${maxLength.toLocaleString()} characters${props.hint ? `, ${props.hint}` : ""}` : props.hint}>
      <TextArea ref={box} rows={rows} placeholder={placeholder} className={cx(boxClass, "max-h-96 resize-none px-3 py-2")} />
    </Field>
  );
}

export function SearchField({ placeholder, className, ...props }: { "aria-label": string; placeholder?: string; className?: string; value: string; onChange: (v: string) => void }) {
  return (
    <AriaSearch {...props} className={cx("group relative", className)}>
      <RiSearchLine aria-hidden className="pointer-events-none absolute start-3 top-2.5 size-4 text-fg-3" />
      <AriaInput placeholder={placeholder} className={cx(boxClass, "h-9 ps-9 pe-9 [&::-webkit-search-cancel-button]:hidden")} />
      <AriaButton aria-label="Clear search" className={cx("absolute inset-y-1 end-1 grid w-7 cursor-pointer place-items-center rounded-sm text-fg-2 group-data-empty:hidden data-hovered:bg-hover", ring)}><RiCloseLine aria-hidden className="size-4" /></AriaButton>
    </AriaSearch>
  );
}

const Tick = () => (
  <span aria-hidden className="mt-px grid size-4.5 shrink-0 place-items-center rounded-[5px] bg-surface text-white ring-1 ring-line-strong transition-colors ring-inset group-data-hovered:ring-fg-3 group-data-selected:bg-accent group-data-selected:ring-accent">
    <RiCheckLine className="size-3.5 opacity-0 group-data-selected:opacity-100" />
  </span>
);

export function Checkbox({ children, className, ...props }: { children: ReactNode; className?: string; value?: string; isSelected?: boolean; isDisabled?: boolean; onChange?: (on: boolean) => void }) {
  return (
    <CheckboxField {...props} className={className}>
      <CheckboxButton className={cx("group flex w-fit cursor-pointer items-start gap-2.5 rounded-sm text-base text-fg data-disabled:cursor-default data-disabled:opacity-45", ring)}><Tick />{children}</CheckboxButton>
    </CheckboxField>
  );
}

export const CheckboxGroup = ({ label, children, ...props }: Omit<CheckboxGroupProps, "children" | "className"> & { label: string; children: ReactNode }) => (
  <AriaCheckboxGroup {...props} className="flex flex-col gap-3"><Label className={labelClass}>{label}</Label>{children}</AriaCheckboxGroup>
);

export function Switch({ children, ...props }: { children?: ReactNode; "aria-label"?: string; isSelected: boolean; isDisabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <AriaSwitch {...props} className={cx("group flex w-fit shrink-0 cursor-pointer items-center gap-2.5 rounded-full text-base font-medium text-fg data-disabled:cursor-default data-disabled:opacity-60", ring)}>
      <span aria-hidden className="flex h-5.5 w-9.5 items-center rounded-full bg-line-strong p-0.5 transition-colors duration-200 group-data-selected:bg-accent">
        <span className="size-4.5 rounded-full bg-white shadow-1 transition-transform duration-200 ease-out group-data-selected:translate-x-4" />
      </span>
      {children}
    </AriaSwitch>
  );
}

export const RadioGroup = ({ children, className, ...props }: { "aria-label": string; value: string; onChange: (v: string) => void; children: ReactNode; className?: string }) => (
  <AriaRadioGroup {...props} className={cx("grid gap-2", className)}>{children}</AriaRadioGroup>
);

export const RadioCard = ({ value, title, description }: { value: string; title: string; description: string }) => (
  <RadioField value={value} className="flex">
    <RadioButton className={cx("group flex flex-1 cursor-pointer items-start gap-3 rounded-md p-3 ring-1 ring-line transition-shadow ring-inset data-hovered:ring-line-strong data-selected:bg-accent-soft data-selected:ring-2 data-selected:ring-accent", ring)}>
      <span aria-hidden className="mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full bg-surface ring-1 ring-line-strong ring-inset group-data-selected:bg-accent group-data-selected:ring-accent"><span className="size-1.5 rounded-full bg-white opacity-0 group-data-selected:opacity-100" /></span>
      <span><span className="block font-medium text-fg">{title}</span><span className="block text-sm text-fg-2">{description}</span></span>
    </RadioButton>
  </RadioField>
);

/** Two to five choices, one picked. */
export function Segmented<T extends string>({ label, value, onChange, options, className }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: ReactNode }[]; className?: string }) {
  return (
    <ToggleButtonGroup aria-label={label} selectionMode="single" disallowEmptySelection selectedKeys={[value]} onSelectionChange={(keys) => { for (const k of keys) onChange(k as T); }} className={cx("flex w-fit max-w-full rounded-md bg-muted p-0.5", className)}>
      {options.map((o) => (
        <ToggleButton key={o.id} id={o.id} className={cx("flex h-8 flex-1 cursor-pointer items-center justify-center rounded-[6px] px-3 text-sm font-medium whitespace-nowrap text-fg-2 transition-colors data-hovered:text-fg data-selected:bg-thumb data-selected:text-fg data-selected:shadow-1", ring)}>{o.label}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

export function Tags({ label, items, onRemove }: { label: string; items: string[]; onRemove: (items: Set<Key>) => void }) {
  return (
    <AriaTagGroup aria-label={label} onRemove={onRemove}>
      <TagList className="flex flex-wrap gap-1.5">
        {items.map((t) => (
          <AriaTag key={t} id={t} textValue={t} className={cx("flex h-7 items-center gap-1 rounded-full bg-accent-soft ps-3 pe-1 text-sm font-medium text-accent-fg", ring)}>
            {t}
            <AriaButton slot="remove" aria-label={`Remove ${t}`} className={cx("grid size-5 cursor-pointer place-items-center rounded-full data-hovered:bg-hover", ring)}><RiCloseLine aria-hidden className="size-3.5" /></AriaButton>
          </AriaTag>
        ))}
      </TagList>
    </AriaTagGroup>
  );
}

/** A read-only value with a label, such as an address to copy. */
export function ReadOnly({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className={labelClass}>{label}</span>
      <div className="flex items-center gap-2 rounded-md bg-sunken p-1.5 ps-3 ring-1 ring-line ring-inset"><code aria-labelledby={id} className="min-w-0 flex-1 font-sans text-sm text-fg wrap-anywhere">{value}</code>{children}</div>
    </div>
  );
}
