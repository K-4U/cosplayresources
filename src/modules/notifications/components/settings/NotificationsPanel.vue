<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SectionCard from '@/components/layout/SectionCard.vue'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {useSettings} from '@/composables/useSettings'
import {useAuth} from '@/modules/users/composables/useAuth'
import {allDeclaredTypes, typeSettingKey} from '@/modules/notifications/registry'
import {previewNotificationSound} from '@/modules/notifications/composables/useNotificationSound'
import {NOTIFICATION_SETTINGS, NOTIFICATIONS_MODULE_KEY} from '@/modules/notifications'
import {isModuleEnabled} from '@/modules'
import {findSound, NOTIFICATION_SOUNDS, readableSoundName} from '@/modules/notifications/sounds'

const CATEGORY_ICONS = {staff: 'mdi:shield-account-outline', engagement: 'mdi:message-text-outline'} as const

const {t, te} = useI18n()
const settings = useSettings(NOTIFICATIONS_MODULE_KEY, NOTIFICATION_SETTINGS)
const {isAdmin, isModerator} = useAuth()

// Generated from the modules' declarations: only mutable types get a switch, staff alerts only for staff.
const switches = computed(() => allDeclaredTypes()
  .filter(({module, declaration}) => isModuleEnabled(module) && declaration.mutable && (declaration.category !== 'staff' || isAdmin.value || isModerator.value))
  .map(({module, type, declaration}) => ({
    key: typeSettingKey(module, type),
    label: t(`notifications.types.${module}.${type}.setting`),
    category: declaration.category,
  })))

// The sounds are the files in public/sounds; a name comes from i18n when there is one, else from the file name.
const soundItems = computed(() => NOTIFICATION_SOUNDS.map(sound => ({
  value: sound.id,
  title: te(`notifications.sounds.${sound.id}`) ? t(`notifications.sounds.${sound.id}`) : readableSoundName(sound.id),
})))
// A saved id whose file was removed shows (and plays) the fallback.
const soundId = computed(() => findSound(settings.soundId)?.id ?? null)

/** Choosing a sound plays it at once, so people hear what they pick. */
function chooseSound(id: string | null) {
  if (!id) return
  settings.soundId = id
  previewNotificationSound(id)
}

const categories = computed(() => (['staff', 'engagement'] as const)
  .map(category => ({category, switches: switches.value.filter(entry => entry.category === category)}))
  .filter(group => group.switches.length))
</script>

<template>
  <div class="wired-stack flex flex-col gap-8">
    <SectionCard icon="mdi:volume-high" tape-seed="preferences-notifications" :title="t('notifications.settings.sound.title')">
      <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ t('notifications.settings.sound.hint') }}</p>
      <div class="flex flex-col gap-3">
        <v-switch v-model="settings.soundEnabled" :label="t('notifications.settings.sound.label')" color="primary" hide-details/>
        <!-- The field has its label above it, so the row lines up on the bottom: the button is as tall as the field (40px, 44px on a phone) and sits level with it. -->
        <div v-if="soundItems.length" class="flex items-end gap-2">
          <BottomSheetSelect
              :items="soundItems"
              :label="t('notifications.settings.sound.choice')"
              :model-value="soundId"
              class="flex-1"
              hide-details
              prepend-inner-icon="mdi:bell-ring-outline"
              variant="outlined"
              @update:model-value="chooseSound"
          />
          <v-btn
              :aria-label="t('notifications.settings.sound.play')"
              class="size-10! shrink-0 max-md:size-11!"
              icon="mdi:play"
              variant="text"
              @click="previewNotificationSound(soundId ?? undefined)"
          />
        </div>
      </div>
    </SectionCard>

    <SectionCard
        v-for="(group, index) in categories"
        :key="group.category"
        :icon="CATEGORY_ICONS[group.category]"
        :title="t(`notifications.settings.${group.category}.label`)"
    >
      <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ t(`notifications.settings.${group.category}.hint`) }}</p>
      <v-switch
          v-for="entry in group.switches"
          :key="entry.key"
          :label="entry.label"
          :model-value="settings[entry.key] !== false"
          color="primary"
          hide-details
          @update:model-value="settings[entry.key] = $event"
      />
      <!-- Decisions are not switchable, so the note sits with the last list of switches. -->
      <p v-if="index === categories.length - 1" class="m-0 mt-4 border-t-2 border-dashed border-line pt-4 text-sm text-medium-emphasis">{{ t('notifications.settings.alwaysOn') }}</p>
    </SectionCard>
  </div>
</template>