import type {AppModule} from './types'

/** Keep the complete registry while exposing only enabled modules. */
export function enabledModules<T extends AppModule>(modules: readonly T[]): T[] {
  return modules.filter(module => module.enabled())
}
