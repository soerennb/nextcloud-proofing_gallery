import { spawnDialog } from '@nextcloud/vue/functions/dialog'

export interface ConfirmActionOptions {
	/** Dialog heading: the question, e.g. "Revoke client link?" */
	name: string
	/** The consequence in one or two sentences. */
	message?: string
	/** Optional list of concrete effects, e.g. affected links. */
	details?: string[]
	/** Verb for the confirming button, e.g. "Revoke link". */
	confirmLabel: string
	cancelLabel?: string
	/** Renders the confirming button in the error variant. */
	destructive?: boolean
}

export interface PromptTextOptions {
	name: string
	message?: string
	inputLabel: string
	inputValue?: string
	inputPlaceholder?: string
	confirmLabel: string
	cancelLabel?: string
	/** Accept an empty answer instead of disabling the confirming button. */
	allowEmpty?: boolean
}

async function open(props: Record<string, unknown>): Promise<boolean | string | null> {
	try {
		// Loaded on first use so callers do not pull the dialog into their initial bundle.
		const { default: ConfirmActionDialog } = await import('../components/ConfirmActionDialog.vue')
		const trigger = document.activeElement
		const result = await spawnDialog(ConfirmActionDialog, props) as boolean | string | null
		if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
		return result
	} catch {
		return null
	}
}

/**
 * Ask for confirmation in an in-app dialog; resolves `false` when cancelled.
 *
 * @param options Heading, consequence and button labels
 */
export async function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
	return await open({ ...options }) === true
}

/**
 * Ask for one line of text; resolves the trimmed text or `null` when cancelled.
 *
 * @param options Heading, field label and button labels
 */
export async function promptText(options: PromptTextOptions): Promise<string | null> {
	const result = await open({ ...options })
	return typeof result === 'string' ? result : null
}
