/** mdi has no 5-step gauge, so the 5 skill levels fill a pie of 8 slices: 2, 3, 5, 6 and 8 (full). */
const PIE_SLICES = [2, 3, 5, 6, 8]

export function skillLevelIcon(level: number): string {
  return `mdi:circle-slice-${PIE_SLICES[level - 1]}`
}
