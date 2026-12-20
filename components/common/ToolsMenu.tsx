import React, { useEffect, useRef } from 'react';

/**
 * Gom các việc ít dùng (thống kê, lưu lịch, xuất PDF) vào một nút "Công cụ".
 * Dùng <details> để mở/đóng được bằng bàn phím mà không cần thêm state.
 */
export default function ToolsMenu({
  busy = false,
  children,
}: {
  busy?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = () => ref.current?.removeAttribute('open');
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !ref.current?.open) return;
      close();
      ref.current.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <details ref={ref} className="tools-menu">
      <summary className="command-icon">
        {busy ? 'Đang tạo…' : 'Công cụ'}
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </summary>
      <div
        className="tools-menu-list"
        onClick={(event) => {
          // Xuất PDF cần giữ menu mở để thấy tiến trình; các mục khác đóng lại.
          const item = (event.target as HTMLElement).closest('button');
          if (item && !item.classList.contains('pdf-export-button'))
            ref.current?.removeAttribute('open');
        }}
      >
        {children}
      </div>
    </details>
  );
}
