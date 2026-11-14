import {abilitiesPlugin} from '@casl/vue'
import type {App} from 'vue'
import {createMongoAbility} from '@casl/ability'
import type {AppAbility} from './ability'
import {defineAbilityFor} from './ability'

export const ability = createMongoAbility<AppAbility>(defineAbilityFor([], '').rules)

export default {
  install(app: App) {
    app.use(abilitiesPlugin, ability, {
      useGlobalProperties: true,
    })
  }
}
