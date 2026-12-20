import { useState } from 'react';
import { RotationRoster, Tour } from '../../types';
import { tourLabel } from '../../utils/rotation';

interface Props {
  roster: RotationRoster;
  /** Danh sách trước khi sửa, để đánh dấu người mới vào tua. */
  original: RotationRoster;
  onChange: (update: (r: RotationRoster) => RotationRoster) => void;
}
const MIN_MEMBERS = 4;

/** Bốn tua hiện cùng lúc: đổi người ngay tại dòng, không phải mở từng tua. */
export default function TourBoard({ roster, original, onChange }: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const nameOf = (id: string) => roster.doctors.find((d) => d.id === id)?.name || 'Chưa chọn';
  const setTour = (id: string, update: (t: Tour) => Tour) =>
    onChange((r) => ({ ...r, tours: r.tours.map((t) => (t.id === id ? update(t) : t)) }));

  return (
    <div className="tour-board">
      {roster.tourOrder.map((tourId, order) => {
        const tour = roster.tours.find((t) => t.id === tourId);
        if (!tour) return null;
        const label = tourLabel(roster, tourId);
        const before = original.tours.find((t) => t.id === tourId)?.doctorIds ?? [];
        const others = roster.doctors.filter((d) => !tour.doctorIds.includes(d.id));
        const missing = MIN_MEMBERS - tour.doctorIds.length;
        return (
          <section
            key={tourId}
            className="tour-card"
            aria-label={`Tua ${label}`}
            // Cùng màu với ô lịch: theo thứ tự tua trong danh mục.
            data-tour-color={roster.tours.indexOf(tour) % 4}
          >
            <header>
              <h4>
                {order + 1}. Tua {label}
              </h4>
              <button
                type="button"
                aria-expanded={renaming === tourId}
                onClick={() => setRenaming(renaming === tourId ? null : tourId)}
              >
                {renaming === tourId ? 'Xong' : 'Đổi tên'}
              </button>
            </header>
            {renaming === tourId && (
              <label>
                Tên tua riêng (để trống thì lấy tên người đầu tiên)
                <input
                  value={tour.name || ''}
                  placeholder={label}
                  onChange={(e) => setTour(tourId, (t) => ({ ...t, name: e.target.value }))}
                />
              </label>
            )}
            <ol>
              {tour.doctorIds.map((doctorId, index) => (
                <li key={index} className={before.includes(doctorId) ? '' : 'tour-new'}>
                  <select
                    aria-label={`Bác sĩ vị trí ${index + 1} của tua ${label}`}
                    value={doctorId}
                    onChange={(e) =>
                      setTour(tourId, (t) => ({
                        ...t,
                        doctorIds: t.doctorIds.map((d, i) => (i === index ? e.target.value : d)),
                      }))
                    }
                  >
                    {!doctorId && <option value="">Chọn bác sĩ</option>}
                    {roster.doctors.map((d) => (
                      <option
                        key={d.id}
                        value={d.id}
                        disabled={d.id !== doctorId && tour.doctorIds.includes(d.id)}
                      >
                        {d.name}
                      </option>
                    ))}
                  </select>
                  {!before.includes(doctorId) && <span className="tour-tag">Mới</span>}
                  <button
                    type="button"
                    aria-label={`Bỏ ${nameOf(doctorId)} khỏi tua ${label}`}
                    onClick={() =>
                      setTour(tourId, (t) => ({
                        ...t,
                        doctorIds: t.doctorIds.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ol>
            {missing > 0 && (
              <p className="tour-missing">
                Cần thêm {missing} bác sĩ (mỗi tua ít nhất {MIN_MEMBERS}).
              </p>
            )}
            <select
              className="tour-add"
              aria-label={`Thêm bác sĩ vào tua ${label}`}
              value=""
              onChange={(e) => {
                const added = e.target.value;
                if (added) setTour(tourId, (t) => ({ ...t, doctorIds: [...t.doctorIds, added] }));
              }}
            >
              <option value="">+ Thêm bác sĩ vào tua…</option>
              {others.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </section>
        );
      })}
    </div>
  );
}
