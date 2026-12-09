export const OTHER_WARNING_PREFIX = 'other:'

export const SAFETY_WARNING_PRESETS = [
  {value: 'respirator_required', labelKey: 'tips.safety.respirator', icon: 'mdi:face-mask'},
  {value: 'well_ventilated', labelKey: 'tips.safety.ventilated', icon: 'mdi:weather-windy'},
  {value: 'skin_irritant', labelKey: 'tips.safety.skinIrritant', icon: 'mdi:alert-decagram-outline'},
  {value: 'fire_hazard', labelKey: 'tips.safety.fireHazard', icon: 'mdi:fire'},
  {value: 'eye_skin_protection', labelKey: 'tips.safety.eyeSkin', icon: 'mdi:glasses'},
  {value: 'sharp_tools', labelKey: 'tips.safety.sharpTools', icon: 'mdi:content-cut'},
] as const

export function safetyWarningText(warning: string, translate: (key: string) => string): string | null {
  if (warning.startsWith(OTHER_WARNING_PREFIX)) {
    return warning.slice(OTHER_WARNING_PREFIX.length).trim() || null
  }
  const preset = SAFETY_WARNING_PRESETS.find(option => option.value === warning)
  return preset ? translate(preset.labelKey) : warning
}
