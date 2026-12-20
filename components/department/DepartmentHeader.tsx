import React, { useState } from 'react';
import { ArrowLeftIcon } from '../icons/ArrowLeftIcon';
import { ArrowRightIcon } from '../icons/ArrowRightIcon';
import { ChartBarIcon } from '../icons/ChartBarIcon';
import { DownloadIcon } from '../icons/DownloadIcon';
import { CalendarIcon } from '../icons/CalendarIcon';
import { XIcon } from '../icons/XIcon';

interface DepartmentHeaderProps {
  currentDate: Date;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday?: () => void;
  onOpenStats: () => void;
  onExportPDF: () => Promise<void>;
  onExportICS: () => void;
  doctorNames: string[];
  selectedDoctor: string | null;
  onSelectDoctor: (doctorName: string | null) => void;
}

const DepartmentHeader: React.FC<DepartmentHeaderProps> = ({
  currentDate,
  onPrevMonth,
  onNextMonth,
  onToday,
  onOpenStats,
  onExportPDF,
  onExportICS,
  doctorNames,
  selectedDoctor,
  onSelectDoctor,
}) => {
  const [isExporting, setIsExporting] = useState(false);

  const handlePDFExport = async () => {
    setIsExporting(true);
    try {
      await onExportPDF();
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="department-command-bar">
      <div className="department-month-controller" role="group" aria-label="Chọn tháng">
        <button onClick={onPrevMonth} className="command-icon" aria-label="Tháng trước">
          <ArrowLeftIcon className="w-6 h-6" />
        </button>
        <h2 className="month-title">
          {`Tháng ${currentDate.getMonth() + 1}, ${currentDate.getFullYear()}`}
        </h2>
        <button onClick={onNextMonth} className="command-icon" aria-label="Tháng sau">
          <ArrowRightIcon className="w-6 h-6" />
        </button>
      </div>
      {onToday && (
        <button type="button" onClick={onToday} className="today-button">
          Hôm nay
        </button>
      )}
      <div className="dc-doctor-filter">
        <select
          className="dc-doctor-picker"
          aria-label="Xem theo bác sĩ"
          data-active={selectedDoctor ? 'true' : undefined}
          value={selectedDoctor ?? ''}
          onChange={(e) => onSelectDoctor(e.target.value || null)}
        >
          <option value="">Tất cả bác sĩ</option>
          {doctorNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {selectedDoctor && (
          <button
            type="button"
            className="dc-doctor-clear"
            onClick={() => onSelectDoctor(null)}
            aria-label="Bỏ chọn bác sĩ"
            title="Bỏ chọn (Esc)"
          >
            <XIcon className="h-4 w-4" strokeWidth={2.5} />
          </button>
        )}
      </div>
      <div className="command-actions">
        <button type="button" onClick={onOpenStats} className="dc-tool" aria-label="Xem thống kê">
          <ChartBarIcon className="h-5 w-5" />
          <span>Thống kê</span>
        </button>
        <button
          type="button"
          onClick={onExportICS}
          className="dc-tool"
          aria-label="Lưu vào lịch điện thoại"
        >
          <CalendarIcon className="h-5 w-5" />
          <span>Lưu vào lịch điện thoại</span>
        </button>
        <button
          type="button"
          onClick={handlePDFExport}
          disabled={isExporting}
          className="dc-tool pdf-export-button"
          aria-label="Xuất PDF"
        >
          <DownloadIcon className="h-5 w-5" />
          <span>{isExporting ? 'Đang tạo PDF…' : 'Xuất PDF'}</span>
        </button>
      </div>
    </div>
  );
};

export default DepartmentHeader;
