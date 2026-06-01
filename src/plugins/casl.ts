import {abilitiesPlugin} from '@casl/vue'
import type {App} from 'vue'
import {createAbility} from './ability'

export const ability = createAbility()

export default {
  install(app: App) {
    app.use(abilitiesPlugin, ability, {
      useGlobalProperties: true,
    })
  }
}
