import { describe, expect, it } from 'vitest'
import { groupActivity } from './activityGroups.ts'
import type { GalleryActivity } from '../services/collaborationAdminApi.ts'

const event = (id: number, actor: string, createdAt: number, type = 'like.changed', fileName: string | null = null): GalleryActivity => ({ id, type, actor, payload: {}, createdAt, fileName })

describe('groupActivity', () => {
	it('folds repeated actions of one visit into one line with their files', () => {
		const visits = groupActivity([
			event(5, 'Ana', 1000, 'like.changed', 'c.jpg'),
			event(4, 'Ana', 990, 'like.changed', 'b.jpg'),
			event(3, 'Ana', 980, 'comment.created', 'b.jpg'),
			event(2, 'Ana', 970, 'like.changed', 'a.jpg'),
		], item => item.type)
		expect(visits).toHaveLength(1)
		expect(visits[0].lines.map(line => [line.label, line.count, line.files])).toEqual([
			['like.changed', 3, ['c.jpg', 'b.jpg', 'a.jpg']],
			['comment.created', 1, ['b.jpg']],
		])
		expect([visits[0].newest, visits[0].oldest]).toEqual([1000, 970])
	})

	it('starts a new visit for another person or after a long pause', () => {
		const visits = groupActivity([
			event(4, 'Ana', 10_000),
			event(3, 'Ben', 9_990),
			event(2, 'Ben', 9_980),
			event(1, 'Ben', 9_980 - 31 * 60),
		], item => item.type)
		expect(visits.map(visit => [visit.actor, visit.lines[0].count])).toEqual([['Ana', 1], ['Ben', 2], ['Ben', 1]])
	})

	it('keeps one visit per person while two guests act at the same time', () => {
		const visits = groupActivity([
			event(4, 'Ana', 100, 'like.changed'),
			event(3, 'Ben', 100, 'like.changed'),
			event(2, 'Ana', 90, 'rating.changed'),
			event(1, 'Ben', 90, 'rating.changed'),
		], item => item.type)
		expect(visits.map(visit => [visit.actor, visit.lines.length])).toEqual([['Ana', 2], ['Ben', 2]])
	})
})
