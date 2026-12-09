<script lang="ts" setup>
import {ref} from 'vue'
import {useDisplay} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {useAuth} from '../composables/useAuth'
import UserAvatar from './UserAvatar.vue'
import UserMenuPanel from './UserMenuPanel.vue'

const {t} = useI18n()
const {user} = useAuth()
const {mobile} = useDisplay()
const menuOpen = ref(false)

// Close once a link or button inside the panel is used, not on a tap on the name or empty space.
function closeOnItemClick(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('a, button, .v-list-item')) menuOpen.value = false
}
</script>

<template>
  <!-- Phones: a panel that slides in from the right edge, the one popup that is not a bottom sheet. -->
  <v-dialog
      v-if="mobile"
      v-model="menuOpen"
      :aria-label="t('userMenu.ariaLabel')"
      class="justify-end!"
      content-class="m-0! h-dvh! max-h-none! max-w-[85vw]! w-80"
      transition="side-panel-right"
  >
    <template #activator="{ props: menuProps }">
      <v-btn :aria-label="t('userMenu.ariaLabel')" class="mr-2" icon v-bind="menuProps">
        <UserAvatar :user-id="user?.userId" size="36"/>
      </v-btn>
    </template>

    <v-card class="h-full! overflow-y-auto rounded-none!">
      <div class="flex justify-end px-2 pt-2">
        <v-btn :aria-label="t('common.close.label')" icon="mdi:close" variant="text" @click="menuOpen = false"/>
      </div>
      <!-- Rows get a finger-sized (56px) target here; a tap on empty space inside the panel keeps it open. -->
      <v-defaults-provider :defaults="{VListItem: {minHeight: 56}}">
        <div @click="closeOnItemClick">
          <UserMenuPanel/>
        </div>
      </v-defaults-provider>
    </v-card>
  </v-dialog>

  <v-menu
      v-else
      v-model="menuOpen"
      :offset="[8, 0]"
      close-on-content-click
      location="bottom end"
  >
    <template #activator="{ props: menuProps }">
      <v-btn :aria-label="t('userMenu.ariaLabel')" class="mr-2" icon v-bind="menuProps">
        <UserAvatar :user-id="user?.userId" size="36"/>
      </v-btn>
    </template>

    <v-card class="rounded-[20px]! overflow-hidden" min-width="280">
      <UserMenuPanel/>
    </v-card>
  </v-menu>
</template>
