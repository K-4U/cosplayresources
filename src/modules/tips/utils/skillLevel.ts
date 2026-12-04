/** mdi has no 5-step gauge, so the 5 skill levels fill a pie of 8 slices: 2, 3, 5, 6 and 8 (full). */
const SKILL_LEVEL_ICONS = [
  'mdi:circle-slice-2',
  'mdi:circle-slice-3',
  'mdi:circle-slice-5',
  'mdi:circle-slice-6',
  'mdi:circle-slice-8',
]

export function skillLevelIcon(level: number): string {
  return SKILL_LEVEL_ICONS[level - 1]
}
