// Danh sách chọn bác sĩ trên điện thoại. Chuyển động theo Lucian UX/UI #031 và #037
// (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/).
// Dùng thay <select> vì danh sách mặc định của máy không gắn hiệu ứng được.
import React, { useEffect, useId, useRef, useState } from 'react';
import { XIcon } from '../icons/XIcon';

interface Props {
  names: string[];
  value: string;
  onChange: (name: string) => void;
}

const COLUMNS = 2;

const initials = (name: string) =>
  name
    .replace(/^Bs\.\s*/i, '')
    .replace(/\(.*?\)/g, '')
    .trim()
    .slice(0, 1)
    .toLocaleUpperCase('vi-VN');

export default function DoctorPicker({ names, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const options = value && !names.includes(value) ? [value, ...names] : names;

  const optionAt = (index: number) =>
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]')[index];

  const close = (returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    // Đợi danh sách hiện ra rồi mới đưa con trỏ tới tên đang chọn.
    const frame = requestAnimationFrame(() => {
      const list = listRef.current;
      const current = list?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!list || !current) return;
      current.focus({ preventScroll: true });
      list.scrollTop = current.offsetTop - (list.clientHeight - current.offsetHeight) / 2;
    });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      cancelAnimationFrame(frame);
    };
  }, [open]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close(true);
      return;
    }
    if (!open) return;
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = (
      {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -COLUMNS,
        ArrowDown: COLUMNS,
        Home: -items.length,
        End: items.length,
      } as Record<string, number>
    )[event.key];
    if (step === undefined) return;
    event.preventDefault();
    optionAt(Math.min(items.length - 1, Math.max(0, index + step)))?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="doctor-picker"
      data-open={open ? 'true' : 'false'}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node))
          setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={value ? `Chọn bác sĩ, đang chọn ${value}` : 'Chọn bác sĩ'}
        onClick={() => setOpen((current) => !current)}
      >
        <span key={value} className="picker-value">
          {value || 'Chọn bác sĩ…'}
        </span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {value && (
        <button
          type="button"
          className="picker-clear"
          aria-label="Bỏ chọn bác sĩ"
          onClick={() => {
            onChange('');
            close(true);
          }}
        >
          <XIcon className="h-5 w-5" strokeWidth={2.5} />
        </button>
      )}
      <ul ref={listRef} id={listId} className="picker-list" role="listbox" aria-label="Bác sĩ">
        {options.map((name, index) => (
          <li
            key={name}
            role="presentation"
            style={{ '--k': Math.min(index, 14) } as React.CSSProperties}
          >
            <button
              type="button"
              role="option"
              aria-selected={name === value}
              tabIndex={-1}
              onClick={() => {
                onChange(name);
                close(true);
              }}
            >
              <span className="picker-avatar" aria-hidden="true">
                {initials(name)}
              </span>
              <span className="picker-name">{name}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
