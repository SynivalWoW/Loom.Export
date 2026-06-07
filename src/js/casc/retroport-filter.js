/*!
	Loom.Export — retroport asset filter
	Restricts targeted manifest discovery to the only asset types the retroport pipeline cares
	about (M2 / SKIN / BLP / ANIM), so batch jobs never waste time resolving unrelated paths.
	License: MIT
 */

const RETROPORT_EXTENSIONS = ['.m2', '.skin', '.blp', '.anim'];

/**
 * Returns true if the given filename is a retroport-relevant asset (M2/SKIN/BLP/ANIM).
 * @param {string} fileName
 * @returns {boolean}
 */
function isRetroportAsset(fileName) {
	if (typeof fileName !== 'string')
		return false;

	const lower = fileName.toLowerCase();
	return RETROPORT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Filter a listfile catalogue down to retroport assets.
 * Accepts a Map<id, name>, or an iterable of [id, name] tuples / bare names.
 * @param {Map<number, string>|Iterable<[number, string]|string>} entries
 * @returns {Map<number|string, string>}
 */
function filterRetroportEntries(entries) {
	const result = new Map();

	if (entries instanceof Map) {
		for (const [id, name] of entries) {
			if (isRetroportAsset(name))
				result.set(id, name);
		}
		return result;
	}

	for (const item of entries) {
		if (Array.isArray(item)) {
			if (isRetroportAsset(item[1]))
				result.set(item[0], item[1]);
		} else if (isRetroportAsset(item)) {
			result.set(item, item);
		}
	}

	return result;
}

module.exports = { RETROPORT_EXTENSIONS, isRetroportAsset, filterRetroportEntries };
