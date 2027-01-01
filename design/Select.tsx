import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Icon } from "./index";
import { ProviderLogo, type ProviderId } from "./logos";

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
  meta?: string;
  group?: string;
  provider?: ProviderId;
  disabled?: boolean;
};

type SelectProps = {
  id: string;
  label: string;
  options: readonly SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: ReactNode;
  error?: string;
  disabled?: boolean;
  inline?: boolean;
  className?: string;
};

export function Select({
  id,
  label,
  options,
  value,
  onChange,
  placeholder = "Choose an option",
  hint,
  error,
  disabled,
  inline,
  className = "",
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const listId = `${id}-listbox`;
  const helpId = `${id}-help`;
  const feedback = error || hint;

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const grouped = useMemo(() => {
    const groups: {
      name?: string;
      items: { option: SelectOption; index: number }[];
    }[] = [];
    const byName = new Map<
      string | undefined,
      { name?: string; items: { option: SelectOption; index: number }[] }
    >();
    options.forEach((option, index) => {
      let bucket = byName.get(option.group);
      if (!bucket) {
        bucket = { name: option.group, items: [] };
        byName.set(option.group, bucket);
        groups.push(bucket);
      }
      bucket.items.push({ option, index });
    });
    return groups;
  }, [options]);

  function findNextEnabled(start: number, step: 1 | -1): number {
    if (!options.length) return -1;
    let i = start;
    for (let tries = 0; tries < options.length; tries++) {
      i = (i + step + options.length) % options.length;
      if (!options[i].disabled) return i;
    }
    return -1;
  }

  function findEdgeEnabled(fromEnd: boolean): number {
    const indices = fromEnd
      ? options.map((_, i) => options.length - 1 - i)
      : options.map((_, i) => i);
    for (const i of indices) {
      if (!options[i].disabled) return i;
    }
    return -1;
  }

  function openMenu(initialIndex?: number) {
    if (disabled || !options.length) return;
    const target =
      initialIndex !== undefined &&
      initialIndex >= 0 &&
      !options[initialIndex]?.disabled
        ? initialIndex
        : selectedIndex >= 0 && !options[selectedIndex].disabled
          ? selectedIndex
          : findEdgeEnabled(false);
    setActiveIndex(Math.max(0, target));
    setOpen(true);
  }

  function commit(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    listRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (
      event.key === "ArrowDown" ||
      event.key === "Enter" ||
      event.key === " "
    ) {
      event.preventDefault();
      openMenu();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(selectedIndex >= 0 ? selectedIndex : findEdgeEnabled(true));
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = findNextEnabled(activeIndex, 1);
      if (next >= 0) setActiveIndex(next);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = findNextEnabled(activeIndex, -1);
      if (prev >= 0) setActiveIndex(prev);
    } else if (event.key === "Home") {
      event.preventDefault();
      const first = findEdgeEnabled(false);
      if (first >= 0) setActiveIndex(first);
    } else if (event.key === "End") {
      event.preventDefault();
      const last = findEdgeEnabled(true);
      if (last >= 0) setActiveIndex(last);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      commit(activeIndex);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className={`fold-field fold-select ${className}`.trim()}
      data-open={open ? "true" : "false"}
      data-inline={inline ? "true" : undefined}
    >
      <label
        id={labelId}
        htmlFor={id}
        className={inline ? "fold-sr-only" : undefined}
      >
        {label}
      </label>
      <div className="fold-select-anchor">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          className="fold-select-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-labelledby={`${labelId} ${id}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={feedback ? helpId : undefined}
          disabled={disabled}
          onClick={() => (open ? setOpen(false) : openMenu())}
          onKeyDown={onTriggerKeyDown}
        >
          <span className="fold-select-value">
            {selected?.provider && (
              <ProviderLogo provider={selected.provider} size="sm" />
            )}
            <span
              className={
                selected ? "fold-select-title" : "fold-select-placeholder"
              }
            >
              {selected ? selected.label : placeholder}
            </span>
          </span>
          <span className="fold-select-end">
            {selected?.meta && (
              <span className="fold-select-meta">{selected.meta}</span>
            )}
            <span className="fold-select-chevron" aria-hidden="true">
              <Icon name="chevron" />
            </span>
          </span>
        </button>

        {open && (
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            className="fold-select-menu"
            aria-labelledby={labelId}
            aria-activedescendant={`${id}-opt-${activeIndex}`}
            onKeyDown={onListKeyDown}
          >
            {grouped.map((group) => (
              <div
                key={group.name ?? "default"}
                className="fold-select-group"
                role={group.name ? "group" : undefined}
                aria-label={group.name}
              >
                {group.name && (
                  <div className="fold-select-group-label" aria-hidden="true">
                    {group.name}
                  </div>
                )}
                {group.items.map(({ option, index }) => {
                  const isSelected = option.value === value;
                  const isActive = index === activeIndex;
                  return (
                    <div
                      key={option.value}
                      id={`${id}-opt-${index}`}
                      role="option"
                      data-option-index={index}
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      className="fold-select-option"
                      data-active={isActive ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!option.disabled) setActiveIndex(index);
                      }}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        commit(index);
                      }}
                    >
                      <span className="fold-select-option-lead">
                        {option.provider && (
                          <ProviderLogo provider={option.provider} size="sm" />
                        )}
                        <span className="fold-select-option-text">
                          <span className="fold-select-option-label">
                            {option.label}
                          </span>
                          {option.description && (
                            <span className="fold-select-option-desc">
                              {option.description}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="fold-select-option-trail">
                        {option.meta && (
                          <span className="fold-select-badge">
                            {option.meta}
                          </span>
                        )}
                        <span className="fold-select-check" aria-hidden="true">
                          {isSelected && <Icon name="tick" />}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
      {feedback && (
        <small id={helpId} role={error ? "alert" : undefined}>
          {feedback}
        </small>
      )}
    </div>
  );
}
