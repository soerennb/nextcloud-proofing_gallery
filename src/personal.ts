import { createApp } from 'vue'

import PersonalSettingsApp from './components/PersonalSettingsApp.vue'
import '@fontsource-variable/manrope/wght.css'
import './styles/studio-tokens.css'
import './styles/studio-settings.css'
import './personal.css'

const root = document.querySelector<HTMLElement>('#proofing-gallery-personal')
if (root) createApp(PersonalSettingsApp, { initialState: JSON.parse(root.dataset.state ?? '{}') }).mount(root)
