<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { IonActionSheet, IonIcon, IonItem, IonLabel, IonList, IonListHeader, IonPopover } from '@ionic/vue'
import { computed } from 'vue'

export type PublicActionMenuButton = { text: string; icon?: string; role?: string; handler?: () => unknown }

const props = defineProps<{
	open: boolean
	/** The click that opened the menu; on wider screens the menu drops from it. */
	event?: Event | null
	header: string
	subHeader?: string
	buttons: PublicActionMenuButton[]
	cssClass: string[]
	/** Phones keep the bottom action sheet; wider screens get a popover at the trigger. */
	sheet: boolean
	/** Inside the lightbox the popover uses the dark viewer surface. */
	dark?: boolean
}>()
const emit = defineEmits<{ dismiss: [] }>()

const actions = computed(() => props.buttons.filter(button => button.role !== 'cancel'))
const popoverClass = computed(() => [...props.cssClass, 'public-action-popover', ...(props.dark ? ['public-action-popover--dark'] : [])].join(' '))

function choose(button: PublicActionMenuButton) {
	emit('dismiss')
	button.handler?.()
}
</script>

<template>
	<IonActionSheet v-if="sheet"
		:is-open="open"
		:css-class="cssClass"
		:header="header"
		:sub-header="subHeader"
		:buttons="buttons"
		@did-dismiss="emit('dismiss')" />
	<IonPopover v-else
		:is-open="open"
		:event="event ?? undefined"
		:css-class="popoverClass"
		:show-backdrop="false"
		side="bottom"
		alignment="end"
		@did-dismiss="emit('dismiss')">
		<IonList lines="none" :aria-label="header">
			<IonListHeader>
				<IonLabel>
					<strong>{{ header }}</strong>
					<small v-if="subHeader">{{ subHeader }}</small>
				</IonLabel>
			</IonListHeader>
			<IonItem v-for="button in actions"
				:key="button.text"
				button
				:detail="false"
				@click="choose(button)">
				<IonIcon v-if="button.icon"
					slot="start"
					:icon="button.icon"
					aria-hidden="true" />
				<IonLabel>{{ button.text }}</IonLabel>
			</IonItem>
		</IonList>
	</IonPopover>
</template>
