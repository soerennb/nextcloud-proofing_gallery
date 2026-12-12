<script setup lang="ts">
import { generateUrl } from '@nextcloud/router'
import CogOutlineIcon from 'vue-material-design-icons/CogOutline.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import { t } from '../l10n.ts'

const href = generateUrl('/settings/user/proofing_gallery')
</script>

<template>
	<!-- The settings live in Nextcloud's personal settings: the link says so before it leaves the app. -->
	<a class="gallery-nav__item" :href="href" :title="t('proofing_gallery', 'Opens in your Nextcloud settings')">
		<CogOutlineIcon aria-hidden="true" :size="20" /><span>{{ t('proofing_gallery', 'Studio settings') }}</span>
		<OpenInNewIcon class="gallery-nav__leaves" aria-hidden="true" :size="16" />
	</a>
</template>
