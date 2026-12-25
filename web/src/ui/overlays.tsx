import { type ReactNode } from "react";
import { Autocomplete, Button as AriaButton, Dialog as AriaDialog, Header, Heading, Input as AriaInput, ListBox, ListBoxItem, Menu as AriaMenu, MenuItem as AriaMenuItem, MenuSection as AriaMenuSection, MenuTrigger, Modal as AriaModal, ModalOverlay, Popover, SearchField as AriaSearch, Select as AriaSelect, SelectValue, Separator, Text, useFilter, type Key, type MenuItemProps, type MenuProps } from "react-aria-components";
import { RiArrowDownSLine, RiCheckLine, RiCloseLine, RiSearchLine, type RemixiconComponentType } from "@remixicon/react";
import { Button } from "./button";
import { cx, ring } from "./cx";
import { boxClass } from "./fields";

export { MenuTrigger };
export const popClass = "rounded-lg bg-raised p-1 shadow-2 outline-none transition duration-150 ease-out data-entering:scale-[0.97] data-entering:opacity-0 data-exiting:opacity-0";
const itemClass = "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-base text-fg outline-none data-focused:bg-hover data-disabled:cursor-default data-disabled:opacity-45";

// ---------- menus ----------
export const Menu = <T extends object>({ children, ...props }: MenuProps<T>) => (
  <Popover offset={6} className={cx(popClass, "min-w-52")}><AriaMenu {...props} className="max-h-[inherit] overflow-auto outline-none">{children}</AriaMenu></Popover>
);
export const MenuItem = ({ icon: Icon, leading, selected, danger, description, children, ...props }: Omit<MenuItemProps, "children" | "className"> & { leading?: ReactNode; selected?: boolean; icon?: RemixiconComponentType; danger?: boolean; description?: string; children: ReactNode }) => (
  <AriaMenuItem textValue={typeof children === "string" ? children : undefined} {...props} className={cx(itemClass, danger && "text-bad")}>
    {Icon && <Icon aria-hidden className={cx("size-4 shrink-0", danger ? "" : "text-fg-2")} />}
    {leading}
    <span className="min-w-0 flex-1"><Text slot="label" className="block truncate">{children}</Text>{description && <Text slot="description" className="block truncate text-xs text-fg-2">{description}</Text>}</span>
    {selected && <RiCheckLine aria-label="Current" className="size-4 shrink-0 text-accent-fg" />}
  </AriaMenuItem>
);
export const MenuSection = ({ title, children }: { title: string; children: ReactNode }) => <AriaMenuSection><Header className="px-2.5 pt-2 pb-1 text-xs text-fg-2">{title}</Header>{children}</AriaMenuSection>;
export const MenuSeparator = () => <Separator className="mx-2 my-1 h-px bg-line" />;

// ---------- select ----------
export function Select<T extends string>({ value, onChange, options, className, ...labels }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; className?: string } & ({ "aria-label": string } | { "aria-labelledby": string })) {
  return (
    <AriaSelect {...labels} value={value} onChange={(k: Key | null) => k !== null && onChange(k as T)} className={className}>
      <AriaButton className={cx(boxClass, "flex h-9 cursor-pointer items-center gap-2 ps-3 pe-2 text-start data-focus-visible:ring-2 data-focus-visible:ring-accent")}>
        <SelectValue className="min-w-0 flex-1 truncate">{({ selectedText }) => selectedText}</SelectValue><RiArrowDownSLine aria-hidden className="size-4 shrink-0 text-fg-2" />
      </AriaButton>
      <Popover className={cx(popClass, "min-w-(--trigger-width)")}>
        <ListBox className="max-h-72 overflow-auto outline-none">
          {options.map((o) => <ListBoxItem key={o.id} id={o.id} textValue={o.label} className={cx(itemClass, "group justify-between")}>{o.label}<RiCheckLine aria-hidden className="size-4 opacity-0 group-data-selected:opacity-100" /></ListBoxItem>)}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}

// ---------- dialogs ----------
const veil = "fixed inset-0 z-40 bg-black/40 transition-opacity duration-200 data-entering:opacity-0 data-exiting:opacity-0";

interface DialogProps { title: string; description?: string; onClose: () => void; children?: ReactNode; footer?: ReactNode; role?: "dialog" | "alertdialog" }

/** A centred dialog. On phones it rises from the bottom. */
export function Modal({ title, description, onClose, children, footer, role, wide }: DialogProps & { wide?: boolean }) {
  return (
    <ModalOverlay isOpen isDismissable={role !== "alertdialog"} onOpenChange={(open) => !open && onClose()} className={cx(veil, "grid place-items-end sm:place-items-center sm:p-6")}>
      <AriaModal className={cx("w-full rounded-t-xl bg-raised shadow-3 transition duration-200 ease-out data-entering:translate-y-4 data-entering:opacity-0 data-exiting:opacity-0 sm:rounded-xl", wide ? "sm:max-w-xl" : "sm:max-w-md")}>
        <AriaDialog role={role} className="flex max-h-[88dvh] flex-col outline-none">
          <div className="flex items-start gap-4 px-6 pt-6">
            <div className="min-w-0 flex-1">
              <Heading slot="title" className="font-display text-xl font-semibold text-fg wrap-anywhere">{title}</Heading>
              {description && <p className="mt-1.5 text-base text-fg-2">{description}</p>}
            </div>
            {role !== "alertdialog" && <Button iconOnly size="sm" variant="tertiary" leadingIcon={RiCloseLine} aria-label="Close" className="-me-2 -mt-1" onPress={onClose} />}
          </div>
          {children && <div className="min-h-0 overflow-y-auto px-6 pt-5 pb-1">{children}</div>}
          {footer && <div className="flex flex-wrap justify-end gap-2 px-6 pt-5 pb-6">{footer}</div>}
        </AriaDialog>
      </AriaModal>
    </ModalOverlay>
  );
}

/** A whole-screen workspace, for editing one thing with nothing else in the way. */
export function Workspace({ title, onClose, header, footer, children }: { title: string; onClose: () => void; header?: ReactNode; footer: ReactNode; children: ReactNode }) {
  return (
    <ModalOverlay isOpen onOpenChange={(open) => !open && onClose()} className={veil}>
      <AriaModal className="fixed inset-0 bg-surface transition duration-250 ease-out data-entering:translate-y-6 data-entering:opacity-0 data-exiting:opacity-0">
        <AriaDialog className="flex h-dvh flex-col outline-none">
          <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3 sm:px-6">
            <Button iconOnly variant="tertiary" leadingIcon={RiCloseLine} aria-label="Close" className="-ms-2" onPress={onClose} />
            <Heading slot="title" className="min-w-0 flex-1 truncate font-display text-xl font-semibold">{title}</Heading>
            {header}
            <div className="hidden items-center gap-2 sm:flex">{footer}</div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden">{footer}</footer>
        </AriaDialog>
      </AriaModal>
    </ModalOverlay>
  );
}

// ---------- search everything ----------
export interface Command { id: string; label: string; icon: RemixiconComponentType; words?: string; run: () => void }

export function CommandPalette({ label, placeholder, groups, onClose }: { label: string; placeholder: string; groups: { title: string; items: Command[] }[]; onClose: () => void }) {
  const { contains } = useFilter({ sensitivity: "base" });
  return (
    <ModalOverlay isOpen isDismissable onOpenChange={(open) => !open && onClose()} className={cx(veil, "flex items-start justify-center px-4 pt-[12vh]")}>
      <AriaModal className="w-full max-w-xl overflow-hidden rounded-xl bg-raised shadow-3 transition duration-150 ease-out data-entering:scale-[0.98] data-entering:opacity-0">
        <AriaDialog aria-label={label} className="outline-none">
          <Autocomplete filter={contains}>
            <AriaSearch aria-label={label} autoFocus className="flex items-center gap-3 border-b px-4">
              <RiSearchLine aria-hidden className="size-4.5 shrink-0 text-fg-3" />
              <AriaInput placeholder={placeholder} className="h-13 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-fg-3 [&::-webkit-search-cancel-button]:hidden" />
            </AriaSearch>
            <AriaMenu className="max-h-[52vh] overflow-auto p-1.5 outline-none" renderEmptyState={() => <p className="p-8 text-center text-fg-2">Nothing found</p>}>
              {groups.filter((g) => g.items.length).map((g) => (
                <AriaMenuSection key={g.title}>
                  <Header className="px-2.5 pt-2.5 pb-1 text-xs text-fg-2">{g.title}</Header>
                  {g.items.map(({ id, label: text, icon: Icon, words, run }) => (
                    <AriaMenuItem key={id} id={id} textValue={`${text} ${words ?? ""}`} onAction={() => { onClose(); run(); }} className={cx(itemClass, "py-2")}><Icon aria-hidden className="size-4 shrink-0 text-fg-2" /><span className="truncate">{text}</span></AriaMenuItem>
                  ))}
                </AriaMenuSection>
              ))}
            </AriaMenu>
          </Autocomplete>
        </AriaDialog>
      </AriaModal>
    </ModalOverlay>
  );
}

export const Trigger = ({ className, ...props }: Omit<React.ComponentProps<typeof AriaButton>, "className"> & { className?: string }) => <AriaButton {...props} className={cx("cursor-pointer", ring, className)} />;
