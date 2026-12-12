<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonTitle, IonToolbar } from '@ionic/vue'
import { t } from '../l10n.ts'
import { closeOutline } from 'ionicons/icons'
import { computed } from 'vue'

const props = defineProps<{ open: boolean; offers: { canLike: boolean; canSelect: boolean; canDecide: boolean }; interval: number }>()
const emit = defineEmits<{ close: [] }>()

// The help lists only the keys this gallery answers, in the words of the decision bar.
const decisionKeys = computed(() => [
	...(props.offers.canLike ? [{ key: 'L', label: t('proofing_gallery', 'Like') }] : []),
	...(props.offers.canSelect ? [{ key: 'P', label: t('proofing_gallery', 'Choose') }] : props.offers.canDecide ? [{ key: 'P', label: t('proofing_gallery', 'Keep') }] : []),
	...(props.offers.canDecide ? [{ key: 'X', label: t('proofing_gallery', 'Set aside') }] : []),
])
</script>

<template>
	<IonModal :is-open="open"
		:show-backdrop="false"
		css-class="proofing-public-overlay lightbox-dialog lightbox-shortcuts-dialog"
		@did-dismiss="emit('close')">
		<IonHeader>
			<IonToolbar>
				<IonTitle>{{ t('proofing_gallery', 'Keyboard shortcuts') }}</IonTitle>
				<IonButtons slot="end">
					<IonButton :aria-label="t('proofing_gallery', 'Close')" @click="emit('close')">
						<IonIcon slot="icon-only" :icon="closeOutline" aria-hidden="true" />
					</IonButton>
				</IonButtons>
			</IonToolbar>
		</IonHeader>
		<IonContent class="ion-padding lightbox-shortcuts">
			<dl>
				<div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>{{ t('proofing_gallery', 'Previous or next photograph') }}</dd></div>
				<div><dt><kbd>{{ t('proofing_gallery', 'Space') }}</kbd></dt><dd>{{ t('proofing_gallery', 'Start or pause slideshow') }}</dd></div>
				<div><dt><kbd>{{ t('proofing_gallery', 'Esc') }}</kbd></dt><dd>{{ t('proofing_gallery', 'Close panel or lightbox') }}</dd></div>
				<div v-for="item in decisionKeys" :key="item.key">
					<dt><kbd>{{ item.key }}</kbd></dt><dd>{{ item.label }}</dd>
				</div>
				<div><dt><kbd>?</kbd></dt><dd>{{ t('proofing_gallery', 'Show this help') }}</dd></div>
			</dl>
			<small>{{ t('proofing_gallery', 'Slideshow interval: {seconds} seconds', { seconds: interval }) }}</small>
		</IonContent>
	</IonModal>
</template>

<style scoped>
.lightbox-shortcuts { --color: var(--ion-text-color); }

.lightbox-shortcuts dl { display: grid; gap: 0; margin: 0 0 18px; }

.lightbox-shortcuts dl div { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 0; border-bottom: 1px solid var(--ion-border-color); }

.lightbox-shortcuts dt { min-width: 102px; }

.lightbox-shortcuts dd { margin: 0; color: var(--ion-color-medium); text-align: end; }

.lightbox-shortcuts kbd { padding: 4px 7px; border: 1px solid var(--ion-border-color); border-radius: 6px; background: var(--ion-color-light); font: inherit; font-size: 12px; }

.lightbox-shortcuts small { color: var(--ion-color-medium); }
</style>
