import type { Doctor, Tour } from '../types';

const PALETTE_SIZE = 4;

/**
 * Mỗi tua một màu cố định theo thứ tự tua trong danh sách hiện hành.
 * Tên tua trên lịch là tên người đứng đầu ca, nên tra theo tên; người đứng đầu tua được ưu tiên.
 */
export const buildTourColors = (
  toursById: Record<string, Tour>,
  doctorsById: Record<string, Doctor>,
): Record<string, number> => {
  const colors: Record<string, number> = {};
  const tours = Object.values(toursById);
  tours.forEach((tour, index) => {
    tour.doctorIds.forEach((id) => {
      const name = doctorsById[id]?.name;
      if (name) colors[name] = index % PALETTE_SIZE;
    });
  });
  tours.forEach((tour, index) => {
    const lead = doctorsById[tour.doctorIds[0]]?.name;
    if (lead) colors[lead] = index % PALETTE_SIZE;
    if (tour.name) colors[tour.name] = index % PALETTE_SIZE;
  });
  return colors;
};
