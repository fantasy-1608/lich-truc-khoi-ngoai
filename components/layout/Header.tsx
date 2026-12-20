import React from 'react';
import { View } from '../../types';
import { GearIcon } from '../icons/GearIcon';
import { CalendarIcon } from '../icons/CalendarIcon';
import { GiftIcon } from '../icons/GiftIcon';
import { LockIcon } from '../icons/LockIcon';
import { UnlockIcon } from '../icons/UnlockIcon';
import ThemeToggle from '../common/ThemeToggle';

interface HeaderProps {
  view: View;
  onViewChange: (view: View) => void;
  onToggleSettings: () => void;
  showEditLock?: boolean;
  canEdit?: boolean;
  onToggleEditLock?: () => void;
}

const TAB_CONFIG = [
  {
    id: View.SCHEDULE,
    label: 'Khối ngoại',
    shortLabel: 'Khối ngoại',
    ariaLabel: 'Xem lịch trực Khối Ngoại',
  },
  {
    id: View.DEPARTMENT_SCHEDULE,
    label: 'Hoạt động khoa',
    shortLabel: 'Hoạt động',
    ariaLabel: 'Xem lịch Hoạt động Khoa',
  },
  {
    id: View.HOLIDAY_SCHEDULE,
    label: 'Lễ tết',
    shortLabel: 'Lễ tết',
    ariaLabel: 'Xem lịch trực Lễ Tết',
  },
];

const MOBILE_TAB_CONFIG = [
  {
    id: View.SCHEDULE,
    shortLabel: 'Lịch trực',
    ariaLabel: 'Xem lịch trực và hoạt động khoa',
  },
  {
    id: View.HOLIDAY_SCHEDULE,
    shortLabel: 'Lễ tết',
    ariaLabel: 'Xem lịch trực Lễ Tết',
  },
];

const Header: React.FC<HeaderProps> = ({
  view,
  onViewChange,
  onToggleSettings,
  showEditLock = false,
  canEdit = false,
  onToggleEditLock,
}) => {
  const handleTabChange = (newView: View) => {
    if (view === newView) return;
    onViewChange(newView);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const index = TAB_CONFIG.findIndex((tab) => tab.id === view);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? 2
          : event.key === 'ArrowRight'
            ? (index + 1) % 3
            : event.key === 'ArrowLeft'
              ? (index + 2) % 3
              : -1;
    if (next < 0) return;
    event.preventDefault();
    handleTabChange(TAB_CONFIG[next].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  const handleMobileTabKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const activeId = view === View.DEPARTMENT_SCHEDULE ? View.SCHEDULE : view;
    const index = MOBILE_TAB_CONFIG.findIndex((tab) => tab.id === activeId);
    const count = MOBILE_TAB_CONFIG.length;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? count - 1
          : event.key === 'ArrowRight'
            ? (index + 1) % count
            : event.key === 'ArrowLeft'
              ? (index + count - 1) % count
              : -1;
    if (next < 0) return;
    event.preventDefault();
    handleTabChange(MOBILE_TAB_CONFIG[next].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <>
      <header
        className="app-header sticky top-0 z-50 border-b bg-white dark:bg-slate-950"
        role="banner"
      >
        <div className="mx-auto flex min-h-14 w-full max-w-[1920px] items-center gap-4 px-3 sm:min-h-16 sm:px-5 lg:px-6">
          <button
            type="button"
            onClick={() => handleTabChange(View.SCHEDULE)}
            className="app-brand flex shrink-0 items-center gap-2.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            aria-label="Mở lịch trực Khối Ngoại"
          >
            <span className="brand-mark" aria-hidden="true">
              LT
            </span>
            <span className="text-lg font-bold tracking-tight sm:text-xl">Lịch trực</span>
          </button>

          {view !== View.SETTINGS ? (
            <nav
              role="tablist"
              aria-label="Chọn loại lịch"
              className="hidden min-w-0 flex-1 sm:flex"
              data-studio-tabs
              style={
                {
                  '--active-tab': Math.max(
                    0,
                    TAB_CONFIG.findIndex((tab) => tab.id === view),
                  ),
                } as React.CSSProperties
              }
              onKeyDown={handleTabKeyDown}
            >
              <span className="studio-tab-pill" aria-hidden="true" />
              {TAB_CONFIG.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  role="tab"
                  aria-selected={view === tab.id}
                  tabIndex={view === tab.id ? 0 : -1}
                  aria-label={tab.ariaLabel}
                  className="roster-primary-tab"
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          ) : (
            <div className="hidden min-w-0 flex-1 items-center gap-2 text-sm text-slate-500 sm:flex dark:text-slate-400">
              <span className="h-5 w-px bg-slate-200 dark:bg-slate-700" />
              <span>Quản trị lịch trực</span>
            </div>
          )}

          <nav
            aria-label="Điều hướng cài đặt"
            className="ml-auto flex shrink-0 items-center gap-1.5"
          >
            {/* Điện thoại: nút sáng/tối nằm trong Cài đặt cho đỡ chật. */}
            <span className="hidden sm:contents">
              <ThemeToggle />
            </span>
            {showEditLock && onToggleEditLock && (
              <button
                type="button"
                onClick={onToggleEditLock}
                className={`edit-mode-button ${canEdit ? 'is-unlocked' : ''}`}
                aria-label={canEdit ? 'Khóa chỉnh sửa' : 'Mở khóa chỉnh sửa'}
                aria-pressed={canEdit}
                title={canEdit ? 'Khóa chỉnh sửa' : 'Mở khóa chỉnh sửa'}
              >
                {canEdit ? <UnlockIcon className="h-4 w-4" /> : <LockIcon className="h-4 w-4" />}
                <span className="hidden lg:inline">{canEdit ? 'Đang chỉnh sửa' : 'Chỉ xem'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSettings}
              className="app-icon-button"
              aria-label={view === View.SETTINGS ? 'Quay lại lịch trực' : 'Mở cài đặt'}
              aria-pressed={view === View.SETTINGS}
              title={view === View.SETTINGS ? 'Quay lại lịch trực' : 'Cài đặt'}
            >
              {view === View.SETTINGS ? (
                <CalendarIcon className="h-5 w-5" />
              ) : (
                <GearIcon className="h-5 w-5" />
              )}
            </button>
          </nav>
        </div>
      </header>

      {view !== View.SETTINGS && (
        <nav
          role="tablist"
          aria-label="Chọn loại lịch"
          className="mobile-bottom-nav sm:hidden"
          style={{
            gridTemplateColumns: `repeat(${MOBILE_TAB_CONFIG.length}, minmax(0, 1fr))`,
          }}
          onKeyDown={handleMobileTabKeyDown}
        >
          <span
            className="mobile-nav-pill"
            aria-hidden="true"
            style={{ '--i': view === View.HOLIDAY_SCHEDULE ? 1 : 0 } as React.CSSProperties}
          />
          {MOBILE_TAB_CONFIG.map((tab) => {
            const isSelected =
              tab.id === View.SCHEDULE
                ? view === View.SCHEDULE || view === View.DEPARTMENT_SCHEDULE
                : view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                aria-label={tab.ariaLabel}
                className="mobile-bottom-tab"
              >
                {tab.id === View.HOLIDAY_SCHEDULE ? (
                  <GiftIcon className="h-5 w-5" />
                ) : (
                  <CalendarIcon className="h-5 w-5" />
                )}
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}
    </>
  );
};

export default Header;
