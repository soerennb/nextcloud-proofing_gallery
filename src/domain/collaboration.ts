export interface LikeState {
	count: number
	mine: boolean
}

export interface NormalizedAnnotation {
	x: number
	y: number
	width: number
	height: number
}

/** Annotation coordinates are stored as hundredths of one percent: 10000 = 100.00%. */
export const ANNOTATION_COORDINATE_SCALE = 10_000

export function toggleOptimisticLike(current?: LikeState): LikeState {
	const state = current ?? { count: 0, mine: false }
	return {
		count: Math.max(0, state.count + (state.mine ? -1 : 1)),
		mine: !state.mine,
	}
}

export function normalizeAnnotationPoint(
	clientX: number,
	clientY: number,
	bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
	size = 800,
): NormalizedAnnotation {
	const normalize = (value: number, start: number, length: number) => Math.round(
		Math.max(0, Math.min(ANNOTATION_COORDINATE_SCALE, ((value - start) / Math.max(1, length)) * ANNOTATION_COORDINATE_SCALE)),
	)
	return {
		x: normalize(clientX, bounds.left, bounds.width),
		y: normalize(clientY, bounds.top, bounds.height),
		width: Math.max(0, Math.min(ANNOTATION_COORDINATE_SCALE, size)),
		height: Math.max(0, Math.min(ANNOTATION_COORDINATE_SCALE, size)),
	}
}

export function missingChunkIndexes(size: number, chunkSize: number, uploaded: number[]): number[] {
	const uploadedSet = new Set(uploaded)
	return Array.from(
		{ length: Math.ceil(size / chunkSize) },
		(_, index) => index,
	).filter(index => !uploadedSet.has(index))
}

export function feedbackVisible(
	visibility: 'private' | 'collaborative',
	actorId: string,
	viewerId: string,
): boolean {
	return visibility === 'collaborative' || actorId === viewerId
}

export function mergeCollaborationState(current: CollaborationState, incoming: CollaborationState, hydratedIds: number[]): CollaborationState {
	const affected = new Set<number>(hydratedIds)
	for (const event of incoming.events ?? []) if (event.payload.fileId) affected.add(event.payload.fileId)
	for (const comment of incoming.comments) affected.add(comment.fileId)
	// Every delta repeats all own ratings; they must only replace ratings, never clear likes or colours.
	const rated = new Set<number>([...affected, ...incoming.ratings.map(rating => rating.fileId)])
	const replaceRecord = <T>(existing: Record<number, T>, values: Record<number, T>): Record<number, T> => {
		const result = { ...existing }
		for (const id of affected) delete result[id]
		return { ...result, ...values }
	}
	const comments = [...current.comments.filter(comment => !hydratedIds.includes(comment.fileId) && !incoming.comments.some(value => value.id === comment.id)), ...incoming.comments]
		.sort((left, right) => left.createdAt - right.createdAt || left.id - right.id)
	const deletedSelectionIds = new Set((incoming.events ?? [])
		.filter(event => event.type === 'selection.deleted')
		.map(event => event.payload.selectionId)
		.filter((id): id is string => Boolean(id)))
	return {
		...incoming,
		likes: replaceRecord(current.likes, incoming.likes),
		colors: replaceRecord(current.colors, incoming.colors),
		colorStates: replaceRecord(current.colorStates, incoming.colorStates),
		comments,
		selections: [...current.selections.filter(selection => !deletedSelectionIds.has(selection.id) && !incoming.selections.some(value => value.id === selection.id)), ...incoming.selections],
		ratings: [...current.ratings.filter(rating => !rated.has(rating.fileId)), ...incoming.ratings],
		cursor: Math.max(current.cursor, incoming.cursor),
	}
}
import type { CollaborationState } from '../publicTypes.ts'
