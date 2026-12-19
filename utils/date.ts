/**
 * Returns a new Date object set to the 1st day of the current month
 * relative to the current local time.
 */
export const getCurrentMonthDate = (): Date => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
};
