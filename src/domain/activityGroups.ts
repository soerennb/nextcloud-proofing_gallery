import type { GalleryActivity } from '../services/collaborationAdminApi.ts'

/** One line in a visit: the same action repeated in a row, with the files it touched. */
export interface ActivityLine { key: number; label: string; count: number; files: string[]; round: number | null }

/** One guest's visit: actions by the same person without a long pause, even while others were active too. */
export interface ActivityVisit { key: number; actor: string; newest: number; oldest: number; lines: ActivityLine[] }

const VISIT_GAP_SECONDS = 30 * 60

/**
 * Groups the newest-first activity feed into visits so ten likes read as one line, not ten.
 *
 * @param events Activity entries, newest first.
 * @param label Turns an entry into its client-facing wording.
 */
export function groupActivity(events: GalleryActivity[], label: (event: GalleryActivity) => string): ActivityVisit[] {
	const visits: ActivityVisit[] = []
	const open = new Map<string, ActivityVisit>()
	for (const event of events) {
		let visit = open.get(event.actor)
		if (!visit || visit.oldest - event.createdAt > VISIT_GAP_SECONDS) {
			visit = { key: event.id, actor: event.actor, newest: event.createdAt, oldest: event.createdAt, lines: [] }
			visits.push(visit)
			open.set(event.actor, visit)
		}
		visit.oldest = event.createdAt
		const text = label(event)
		const file = typeof event.payload.filename === 'string' && event.payload.filename ? event.payload.filename : event.fileName ?? ''
		const round = typeof event.payload.round === 'number' ? event.payload.round : null
		const line = visit.lines.find(candidate => candidate.label === text && candidate.round === round)
		if (line) {
			line.count++
			if (file && !line.files.includes(file)) line.files.push(file)
		} else {
			visit.lines.push({ key: event.id, label: text, count: 1, files: file ? [file] : [], round })
		}
	}
	return visits
}
