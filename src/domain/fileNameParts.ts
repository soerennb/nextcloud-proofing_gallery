// Splits a file name into the part that may be shortened and the extension that must stay readable.
export function fileNameParts(name: string): [stem: string, extension: string] {
	const dot = name.lastIndexOf('.')
	if (dot <= 0 || dot === name.length - 1 || name.length - dot > 6) return [name, '']
	return [name.slice(0, dot), name.slice(dot)]
}
