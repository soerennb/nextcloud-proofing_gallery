<script setup lang="ts">
import axios from '@nextcloud/axios'
import { t } from '../l10n.ts'
import { generateOcsUrl } from '@nextcloud/router'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'

interface GroupOption { id: string; displayname: string }

/**
 * Searchable group picker for access settings. An empty selection means
 * everyone may use the feature, which the help line below says out loud.
 */
const model = defineModel<string[]>({ required: true })
defineProps<{ label: string; emptyLabel: string }>()

const inputId = `proofing-gallery-group-select-${useId()}`
const options = ref<GroupOption[]>([])
const loading = ref(false)
const failed = ref(false)
const lastQuery = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined
let request = 0

const selected = computed<GroupOption[]>(() => model.value.map(id => options.value.find(option => option.id === id) ?? { id, displayname: id }))

async function search(query = '') {
	lastQuery.value = query
	failed.value = false
	const current = ++request
	loading.value = true
	try {
		const { data } = await axios.get<{ ocs: { data: { groups: GroupOption[] } } }>(generateOcsUrl('cloud/groups/details'), { params: { search: query, limit: 20 } })
		if (current !== request) return
		const known = new Map(options.value.map(option => [option.id, option]))
		for (const group of data.ocs.data.groups) known.set(group.id, { id: group.id, displayname: group.displayname || group.id })
		options.value = [...known.values()]
	} catch {
		if (current === request) failed.value = true
	} finally {
		if (current === request) loading.value = false
	}
}

function onSearch(query: string) {
	request++
	failed.value = false
	loading.value = true
	clearTimeout(searchTimer)
	searchTimer = setTimeout(() => { void search(query) }, 250)
}

onMounted(() => { void search() })
onBeforeUnmount(() => { clearTimeout(searchTimer); request++ })
</script>

<template>
	<div class="studio-field admin-group-select"
		:class="{ 'admin-group-select--empty': !model.length }"
		:style="{ '--admin-group-select-empty': JSON.stringify(t('proofing_gallery', 'Choose groups…')) }">
		<label class="studio-field__label" :for="inputId">{{ label }}</label>
		<NcSelect
			:model-value="selected"
			:options="options"
			:input-id="inputId"
			label-outside
			:aria-describedby="model.length ? undefined : `${inputId}-empty`"
			:loading="loading"
			label="displayname"
			track-by="id"
			multiple
			keep-open
			@search="onSearch"
			@update:model-value="(value: GroupOption[] | null) => { model = (value ?? []).map(group => group.id) }">
			<template #no-options>
				{{ failed ? t('proofing_gallery', 'Could not load groups.') : loading ? t('proofing_gallery', 'Searching…') : t('proofing_gallery', 'No matching groups') }}
			</template>
		</NcSelect>
		<div v-if="failed" role="alert">
			{{ t('proofing_gallery', 'Could not load groups.') }}
			<button type="button" @click="search(lastQuery)">
				{{ t('proofing_gallery', 'Try again') }}
			</button>
		</div>
		<p v-if="!model.length" :id="`${inputId}-empty`" class="studio-field__help">
			{{ emptyLabel }}
		</p>
	</div>
</template>

<style scoped>
/* NcSelect hides placeholders in multiple mode, so the empty field names its meaning itself until it is opened. */
.admin-group-select--empty :deep(.v-select:not(.vs--open) .vs__selected-options)::before {
	content: var(--admin-group-select-empty);
	align-self: center;
	overflow: hidden;
	padding-inline-start: 8px;
	color: var(--color-text-maxcontrast);
	pointer-events: none;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
