/*!
	Loom.Export — retroport batch / direct-to-converter pipeline
	Additive module (the interactive GUI export flow is untouched). Given a manifest_queue.json,
	it exports each model AND all of its dependencies into ONE folder per model
	(`To Convert/<Category>/<ModelName>/`) and writes an augmented manifest naming the entry .m2
	the converter must read first plus every dependency file. It can then hand each folder off to
	the Python `loom_orchestrator.py`.

	It reuses the existing RAW exporter (M2Exporter.exportRaw): forcing
	`config.enableSharedChildren = false` makes every child (skin/anim/skel/blp) land in the M2's
	own folder, which is exactly the single-folder layout the converter expects.
	License: MIT
 */

const path = require('path');

const TO_CONVERT_ROOT = 'To Convert';
const ORCHESTRATOR_SCRIPT = 'loom_orchestrator.py';

/** Strip characters that are illegal in folder / file names. */
function sanitizeName(name) {
	return String(name).replace(/[\\/:*?"<>|]/g, '').trim();
}

/** Build the single per-model output folder: <export>/To Convert/<Category>/<ModelName>/ */
function modelOutDir(exportDirectory, category, modelName) {
	return path.join(exportDirectory, TO_CONVERT_ROOT, sanitizeName(category), sanitizeName(modelName));
}

/** Shape the augmented per-model manifest (the entry .m2 + every dependency, by basename). */
function buildModelManifest(modelName, category, entryFileName, fileManifest) {
	return {
		modelName,
		category,
		entry: entryFileName,
		files: (fileManifest || []).map((entry) => ({
			type: entry.type,
			fileDataID: entry.fileDataID,
			file: path.basename(entry.file)
		}))
	};
}

/** Resolve a queue entry to a concrete fileDataID / fileName / modelName / category. */
function resolveEntry(entry, listfile) {
	let fileDataID = entry.fileDataID;
	let fileName = entry.fileName;

	if (fileDataID === undefined && fileName !== undefined)
		fileDataID = listfile.getByFilename(fileName);

	if (fileName === undefined && fileDataID !== undefined)
		fileName = listfile.getByID(fileDataID);

	const modelName = entry.modelName ?? path.basename(fileName ?? String(fileDataID), path.extname(fileName ?? ''));
	const category = entry.category ?? 'Uncategorized';

	return { fileDataID, fileName, modelName, category };
}

/**
 * Export a single queue entry (model + all dependencies) into its own folder and write the
 * augmented manifest. Returns { modelName, category, outDir, manifest }.
 */
async function exportQueueEntry(entry, helper, deps) {
	const { core, listfile, modelViewerUtils, fs } = deps;
	const config = core.view.config;
	const { fileDataID, fileName, modelName, category } = resolveEntry(entry, listfile);

	const outDir = modelOutDir(config.exportDirectory, category, modelName);
	fs.mkdirSync(outDir, { recursive: true });
	const exportPath = path.join(outDir, sanitizeName(modelName) + '.m2');

	// Force a single-folder RAW export that drags in every dependency.
	const previous = {
		enableSharedChildren: config.enableSharedChildren,
		modelsExportSkin: config.modelsExportSkin,
		modelsExportSkel: config.modelsExportSkel,
		modelsExportAnim: config.modelsExportAnim
	};
	config.enableSharedChildren = false;
	config.modelsExportSkin = true;
	config.modelsExportSkel = true;
	config.modelsExportAnim = true;

	const fileManifest = [];
	try {
		const data = await core.view.casc.getFile(fileDataID);
		await modelViewerUtils.export_model({
			core,
			data,
			file_data_id: fileDataID,
			file_name: fileName,
			format: 'RAW',
			export_path: exportPath,
			helper,
			file_manifest: fileManifest
		});
	} finally {
		Object.assign(config, previous);
	}

	const manifest = buildModelManifest(modelName, category, path.basename(exportPath), fileManifest);
	fs.writeFileSync(path.join(outDir, sanitizeName(modelName) + '.loom.json'), JSON.stringify(manifest, null, '\t'));

	return { modelName, category, outDir, manifest };
}

/**
 * Process a manifest_queue.json: export every entry into its own folder, aggregate a top-level
 * index, and (optionally) hand each folder to the orchestrator. Returns { index, indexPath }.
 * @param {string} queuePath
 * @param {object} [deps] injectable dependencies (defaults to the live app modules)
 */
async function runManifestQueue(queuePath, deps = defaultDeps()) {
	const { core, ExportHelper, fs } = deps;
	const queue = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
	const entries = Array.isArray(queue.entries) ? queue.entries : [];

	const helper = new ExportHelper(entries.length || 1, 'model');
	helper.start();

	const index = [];
	for (const entry of entries) {
		if (helper.isCancelled())
			break;

		try {
			const result = await exportQueueEntry(entry, helper, deps);
			helper.mark(result.modelName, true);
			index.push({
				modelName: result.modelName,
				category: result.category,
				folder: path.relative(core.view.config.exportDirectory, result.outDir)
			});

			if (deps.onModelExported)
				await deps.onModelExported(result.outDir, result.manifest);
		} catch (e) {
			helper.mark(entry.modelName ?? String(entry.fileDataID), false, e.message, e.stack);
		}
	}

	helper.finish();

	const indexPath = path.join(core.view.config.exportDirectory, TO_CONVERT_ROOT, 'loom_export_index.json');
	fs.mkdirSync(path.dirname(indexPath), { recursive: true });
	fs.writeFileSync(indexPath, JSON.stringify({ models: index }, null, '\t'));

	return { index, indexPath };
}

/** Spawn the Python orchestrator for one exported model folder. */
function spawnOrchestrator(outDir, manifest, childProcess) {
	const mapping = JSON.stringify({ internal_name: manifest.modelName, target_folder: manifest.category });
	return childProcess.spawn('python', [ORCHESTRATOR_SCRIPT, outDir, mapping]);
}

/** Wire up the live application modules (lazy: never touched when deps are injected for tests). */
function defaultDeps() {
	const core = require('../core');
	const childProcess = require('child_process');

	return {
		core,
		listfile: require('./listfile'),
		ExportHelper: require('./export-helper'),
		modelViewerUtils: require('../ui/model-viewer-utils'),
		fs: require('fs'),
		onModelExported: (outDir, manifest) => {
			/* istanbul ignore next */
			if (core.view.config.retroportInvokeOrchestrator)
				spawnOrchestrator(outDir, manifest, childProcess);
		}
	};
}

module.exports = {
	TO_CONVERT_ROOT,
	sanitizeName,
	modelOutDir,
	buildModelManifest,
	resolveEntry,
	exportQueueEntry,
	runManifestQueue,
	spawnOrchestrator,
	defaultDeps
};
