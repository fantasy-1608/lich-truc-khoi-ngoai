import React from 'react';
import { Doctor, Tour, ImportData, RotationConfig, RotationVersion } from '../../types';
import { ToastType } from '../../hooks/useToast';
import RotationSettings from './RotationSettings';
import { ScheduleMonthStorageData } from '../../services/scheduleStorage';
import GeneralSettings from './GeneralSettings';

import DataManager from './DataManager';
import ThemeToggle from '../common/ThemeToggle';

interface SettingsViewProps {
  rotationConfig: RotationConfig;
  canWrite: boolean;
  onApplyRotation: (
    version: RotationVersion,
    base: string | null,
    months: Record<string, string | null>,
    data: ScheduleMonthStorageData,
  ) => Promise<void>;
  doctors: Doctor[];
  tours: Tour[];
  tourOrder: string[];
  showPkdv: boolean;
  showAddDoctorShortcut: boolean;
  rotationStartDate: string | null;
  onSetRotationStartDate: (date: string | null) => void;
  onAddDoctor: (name: string, isCtch: boolean) => void;
  onRemoveDoctor: (id: string) => void;
  onUpdateDoctor: (id: string, updatedDoctor: Partial<Omit<Doctor, 'id'>>) => void;
  onUpdateDoctorInTour: (tourId: string, doctorIndex: number, newDoctorId: string) => void;
  onReorderTours: (newOrder: string[]) => void;
  onTogglePkdvVisibility: () => void;
  onToggleAddDoctorShortcut: () => void;
  onAddDoctorToTour: (tourId: string) => void;
  onRemoveDoctorFromTour: (tourId: string, doctorIndex: number) => void;
  onImportData: (data: ImportData, onSuccess?: () => void) => void;
  dataToExport: ImportData;
  onDone: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  showToast: (message: string, type: ToastType) => void;
}

const SettingsView: React.FC<SettingsViewProps> = (props) => {
  const { onDone, showToast, ...restProps } = props;

  return (
    <div className="settings-workspace max-w-7xl mx-auto pb-12 px-4">
      <div className="flex justify-between items-center gap-4 mb-4">
        <h2 className="text-2xl font-bold tracking-tight">Cài đặt</h2>
        <button type="button" onClick={onDone} className="settings-done">
          Hoàn tất
        </button>
      </div>

      <RotationSettings
        config={props.rotationConfig}
        canWrite={props.canWrite}
        onApply={props.onApplyRotation}
        onDirtyChange={props.onDirtyChange}
      >
        <div className="flex items-center justify-between gap-3 py-2 sm:hidden">
          <span className="font-bold">Giao diện sáng / tối</span>
          <ThemeToggle />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="settings-box">
            <GeneralSettings
              showPkdv={restProps.showPkdv}
              showAddDoctorShortcut={restProps.showAddDoctorShortcut}
              onTogglePkdvVisibility={restProps.onTogglePkdvVisibility}
              onToggleAddDoctorShortcut={restProps.onToggleAddDoctorShortcut}
              rotationStartDate={restProps.rotationStartDate}
              onSetRotationStartDate={restProps.onSetRotationStartDate}
            />
          </div>
          <div className="settings-box">
            <DataManager
              onImport={restProps.onImportData}
              dataToExport={restProps.dataToExport}
              showToast={showToast}
            />
          </div>
        </div>
      </RotationSettings>
    </div>
  );
};

export default SettingsView;
