import React, { useState } from 'react';
import { RotationRoster } from '../../types';
import { tourLabel } from '../../utils/rotation';

interface Props {
  roster: RotationRoster;
  onAddDoctor: (name: string, isCtch: boolean) => void;
  onRemoveDoctor: (id: string) => void;
  onUpdateDoctor: (id: string, update: { name?: string; isCtch?: boolean }) => void;
}
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();

export default function DoctorManager({
  roster,
  onAddDoctor,
  onRemoveDoctor,
  onUpdateDoctor,
}: Props) {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [isCtch, setCtch] = useState(false);
  const { doctors, tours, tourOrder } = roster;
  const duplicated = doctors.some((d) => d.name.trim().toLowerCase() === name.trim().toLowerCase());
  const toursOf = (id: string) =>
    tourOrder
      .filter((tourId) => tours.find((t) => t.id === tourId)?.doctorIds.includes(id))
      .map((tourId) => `Tua ${tourLabel(roster, tourId)}`)
      .join(', ');
  const shown = doctors.filter((d) => fold(d.name).includes(fold(query)));

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || duplicated) return;
    onAddDoctor(name.trim(), isCtch);
    setName('');
    setCtch(false);
    setQuery('');
  };

  return (
    <div className="doctor-list">
      <form onSubmit={add} className="doctor-add">
        <label>
          Tên bác sĩ mới
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bs. …" />
        </label>
        <label className="doctor-check">
          <input type="checkbox" checked={isCtch} onChange={(e) => setCtch(e.target.checked)} />
          Khoa CTCH
        </label>
        <button type="submit" disabled={!name.trim() || duplicated}>
          Thêm bác sĩ
        </button>
        {!!name.trim() && duplicated && (
          <p className="tour-missing">Tên này đã có trong danh sách.</p>
        )}
      </form>
      <label>
        Tìm trong {doctors.length} bác sĩ ({doctors.filter((d) => d.isCtch).length} khoa CTCH)
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <ul>
        {shown.map((doctor) => {
          const assigned = toursOf(doctor.id);
          return (
            <li key={doctor.id}>
              <input
                aria-label="Tên bác sĩ"
                value={doctor.name}
                onChange={(e) => onUpdateDoctor(doctor.id, { name: e.target.value })}
              />
              <label className="doctor-check">
                <input
                  type="checkbox"
                  checked={!!doctor.isCtch}
                  onChange={(e) => onUpdateDoctor(doctor.id, { isCtch: e.target.checked })}
                />
                CTCH
              </label>
              <span className="doctor-tours">{assigned || 'Chưa vào tua nào'}</span>
              <button
                type="button"
                disabled={!!assigned}
                title={assigned ? 'Bỏ khỏi tua trước rồi mới xóa được' : undefined}
                aria-label={`Xóa ${doctor.name}`}
                onClick={() => onRemoveDoctor(doctor.id)}
              >
                Xóa
              </button>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="rotation-note">Không có bác sĩ nào khớp.</p>}
    </div>
  );
}
