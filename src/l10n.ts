// Imported as t and n so tests that mock @nextcloud/l10n with those names also cover this module.
import { t as translate, n as translatePlural } from '@nextcloud/l10n'

/**
 * Translation for this app's own UI. Vue renders every translated string as text or an
 * attribute value, so the string must be plain text: the library default escapes placeholders
 * and serializes the result through DOMPurify, which shows a gallery called "Anna & Ben" as
 * "Anna &amp; Ben". Import `t` and `n` from here, never from `@nextcloud/l10n`, and never pass
 * the result to `v-html`.
 */
type Placeholders<T extends string> = NonNullable<Parameters<typeof translatePlural<T, T>>[4]>

export function t<T extends string>(app: string, text: T, placeholders?: Placeholders<T>, count?: number): string {
	return translate(app, text, placeholders, count, { escape: false, sanitize: false })
}

export function n<S extends string, P extends string>(app: string, singular: S, plural: P, count: number, placeholders?: NonNullable<Parameters<typeof translatePlural<S, P>>[4]>): string {
	return translatePlural(app, singular, plural, count, placeholders, { escape: false, sanitize: false })
}
