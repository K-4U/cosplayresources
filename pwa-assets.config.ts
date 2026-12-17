import {defineConfig, minimal2023Preset} from '@vite-pwa/assets-generator/config'

// Favicons and touch icons, generated from the logo: `npm run generate:pwa-assets` after the logo changes.
export default defineConfig({
  headLinkOptions: {preset: '2023'},
  // the logo brings its own margin, so the browser-tab icons get no extra padding
  preset: {...minimal2023Preset, transparent: {...minimal2023Preset.transparent, padding: 0}},
  images: ['public/logo.png'],
})
