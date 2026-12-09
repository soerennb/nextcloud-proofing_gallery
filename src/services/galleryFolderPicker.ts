import { FilePickerClosed, FilePickerType, getFilePickerBuilder } from '@nextcloud/dialogs'

import type { Gallery } from '../types.ts'

/**
 * Path of a picked folder relative to the gallery's main folder, or null when it lies outside.
 *
 * @param root Display path of the gallery folder in the owner's files
 * @param picked Path of the folder chosen in the file picker
 */
export function galleryRelativePath(root: string, picked: string): string | null {
	const base = root.replace(/\/+$/, '')
	if (picked !== base && !picked.startsWith(`${base}/`)) return null
	return picked.slice(base.length).replace(/^\/+/, '')
}

export type GalleryFolderPick
	= | { status: 'picked', path: string }
	| { status: 'cancelled' }
	| { status: 'outside' }
	| { status: 'unavailable' }

/**
 * Let the owner choose a folder inside the gallery with the Nextcloud file picker.
 * Resolves `unavailable` when the gallery folder has no owner-visible path, so
 * callers can fall back to typing a path.
 *
 * @param gallery Gallery whose main folder bounds the choice
 * @param title File picker heading
 * @param startPath Folder relative to the gallery to open first
 */
export async function pickGalleryFolder(gallery: Gallery, title: string, startPath = ''): Promise<GalleryFolderPick> {
	const root = gallery.source.type === 'folder' ? gallery.source.displayPath : null
	if (!root) return { status: 'unavailable' }
	try {
		const nodes = await getFilePickerBuilder(title)
			.setMultiSelect(false)
			.allowDirectories()
			.setType(FilePickerType.Choose)
			.startAt([root.replace(/\/+$/, ''), startPath.replace(/^\/+/, '')].filter(Boolean).join('/') || '/')
			.setCanPick(node => node.type === 'folder' && galleryRelativePath(root, node.path) !== null)
			.build()
			.pickNodes()
		const path = nodes[0] ? galleryRelativePath(root, nodes[0].path) : null
		return path === null ? { status: 'outside' } : { status: 'picked', path }
	} catch (error) {
		return error instanceof FilePickerClosed ? { status: 'cancelled' } : { status: 'unavailable' }
	}
}
