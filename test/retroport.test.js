/*!
	Loom.Export — retroport pipeline tests (node:test, no external deps)
	Run with: node --test test/   (or: bun test)
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const filter = require('../src/js/casc/retroport-filter.js');
const batch = require('../src/js/casc/retroport-batch.js');

test('isRetroportAsset only accepts M2/SKIN/BLP/ANIM', () => {
	assert.equal(filter.isRetroportAsset('creature/foo.m2'), true);
	assert.equal(filter.isRetroportAsset('creature/foo00.skin'), true);
	assert.equal(filter.isRetroportAsset('textures/foo.BLP'), true);
	assert.equal(filter.isRetroportAsset('anim/foo.anim'), true);
	assert.equal(filter.isRetroportAsset('world/foo.wmo'), false);
	assert.equal(filter.isRetroportAsset(12345), false);
});

test('filterRetroportEntries keeps only relevant entries (Map and tuple/array forms)', () => {
	const asMap = new Map([
		[1, 'creature/foo.m2'],
		[2, 'world/bar.wmo'],
		[3, 'creature/foo00.skin'],
	]);
	const filteredMap = filter.filterRetroportEntries(asMap);
	assert.deepEqual([...filteredMap.keys()], [1, 3]);

	const asTuples = filter.filterRetroportEntries([
		[10, 'a.m2'],
		[11, 'a.txt'],
	]);
	assert.deepEqual([...asTuples.keys()], [10]);

	const asNames = filter.filterRetroportEntries(['a.blp', 'b.lua']);
	assert.deepEqual([...asNames.keys()], ['a.blp']);
});

test('sanitizeName / modelOutDir build the single per-model folder', () => {
	assert.equal(batch.sanitizeName('Wind:saber?Cat'), 'WindsaberCat');
	const dir = batch.modelOutDir('/export', 'Druid', 'WindsaberCat');
	assert.equal(dir, path.join('/export', 'To Convert', 'Druid', 'WindsaberCat'));
});

test('buildModelManifest names the entry and lists every dependency by basename', () => {
	const manifest = batch.buildModelManifest('WindsaberCat', 'Druid', 'WindsaberCat.m2', [
		{ type: 'M2', fileDataID: 1, file: '/abs/WindsaberCat.m2' },
		{ type: 'SKIN', fileDataID: 2, file: '/abs/WindsaberCat00.skin' },
		{ type: 'BLP', fileDataID: 3, file: '/abs/tex/body.blp' },
	]);
	assert.equal(manifest.entry, 'WindsaberCat.m2');
	assert.deepEqual(manifest.files.map((f) => f.file), ['WindsaberCat.m2', 'WindsaberCat00.skin', 'body.blp']);
	assert.equal(manifest.files[2].type, 'BLP');
});

test('resolveEntry fills in name/id/model/category', () => {
	const listfile = { getByID: (id) => `creature/model${id}.m2`, getByFilename: () => 555 };
	const byId = batch.resolveEntry({ fileDataID: 7, category: 'Druid', modelName: 'Cat' }, listfile);
	assert.equal(byId.fileName, 'creature/model7.m2');
	assert.equal(byId.modelName, 'Cat');

	const byName = batch.resolveEntry({ fileName: 'creature/wolf.m2' }, listfile);
	assert.equal(byName.fileDataID, 555);
	assert.equal(byName.modelName, 'wolf');
	assert.equal(byName.category, 'Uncategorized');
});

test('spawnOrchestrator passes the folder + mapping to python', () => {
	const calls = [];
	const childProcess = { spawn: (cmd, args) => calls.push([cmd, args]) };
	batch.spawnOrchestrator('/out/Druid/Cat', { modelName: 'Cat', category: 'Druid' }, childProcess);
	assert.equal(calls[0][0], 'python');
	assert.equal(calls[0][1][0], 'loom_orchestrator.py');
	assert.equal(calls[0][1][1], '/out/Druid/Cat');
	assert.deepEqual(JSON.parse(calls[0][1][2]), { internal_name: 'Cat', target_folder: 'Druid' });
});

function makeFakeDeps(exportDirectory) {
	class FakeHelper {
		constructor(count) {
			this.count = count;
			this.cancelled = false;
			this.marks = [];
		}
		start() {}
		isCancelled() {
			return false;
		}
		mark(name, ok) {
			this.marks.push({ name, ok });
		}
		finish() {
			this.finished = true;
		}
	}

	const config = {
		exportDirectory,
		enableSharedChildren: true,
		modelsExportSkin: false,
		modelsExportSkel: false,
		modelsExportAnim: false,
	};

	const exportCalls = [];
	const modelViewerUtils = {
		// Simulate M2Exporter.exportRaw with enableSharedChildren=false: write the m2 + a skin
		// into the model's own folder and record them in file_manifest.
		export_model: async (opts) => {
			exportCalls.push({ enableSharedChildren: config.enableSharedChildren, format: opts.format });
			const dir = path.dirname(opts.export_path);
			fs.writeFileSync(opts.export_path, 'M2');
			const skin = path.join(dir, path.basename(opts.export_path, '.m2') + '00.skin');
			fs.writeFileSync(skin, 'SKIN');
			opts.file_manifest.push({ type: 'M2', fileDataID: opts.file_data_id, file: opts.export_path });
			opts.file_manifest.push({ type: 'SKIN', fileDataID: 999, file: skin });
		},
	};

	const onModelExported = [];

	return {
		config,
		exportCalls,
		onModelExported,
		deps: {
			core: { view: { config, casc: { getFile: async () => 'DATA' } } },
			listfile: { getByID: (id) => `creature/model${id}.m2`, getByFilename: () => 123 },
			ExportHelper: FakeHelper,
			modelViewerUtils,
			fs,
			onModelExported: (outDir, manifest) => onModelExported.push({ outDir, manifest }),
		},
	};
}

test('runManifestQueue exports each model into one folder + writes manifests and index', async () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'loomexport-'));
	const { deps, config, exportCalls, onModelExported } = makeFakeDeps(root);

	const queuePath = path.join(root, 'manifest_queue.json');
	fs.writeFileSync(
		queuePath,
		JSON.stringify({
			entries: [
				{ fileDataID: 1001, category: 'Druid', modelName: 'WindsaberCat' },
				{ fileDataID: 2002, category: 'Mage', modelName: 'ArcaneOrb' },
			],
		}),
	);

	const { index, indexPath } = await batch.runManifestQueue(queuePath, deps);

	// one folder per model, each containing the entry m2, its skin and the augmented manifest
	const catDir = path.join(root, 'To Convert', 'Druid', 'WindsaberCat');
	assert.ok(fs.existsSync(path.join(catDir, 'WindsaberCat.m2')));
	assert.ok(fs.existsSync(path.join(catDir, 'WindsaberCat00.skin')));

	const manifest = JSON.parse(fs.readFileSync(path.join(catDir, 'WindsaberCat.loom.json'), 'utf8'));
	assert.equal(manifest.entry, 'WindsaberCat.m2');
	assert.deepEqual(manifest.files.map((f) => f.type), ['M2', 'SKIN']);

	// the RAW export ran with single-folder mode forced on
	assert.equal(exportCalls[0].enableSharedChildren, false);
	assert.equal(exportCalls[0].format, 'RAW');
	// ...and the original config was restored afterwards
	assert.equal(config.enableSharedChildren, true);

	// aggregated index + per-model orchestrator hook
	assert.equal(index.length, 2);
	const writtenIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
	assert.equal(writtenIndex.models.length, 2);
	assert.equal(onModelExported.length, 2);

	fs.rmSync(root, { recursive: true, force: true });
});

test('runManifestQueue records a failure when a model export throws', async () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'loomexport-'));
	const { deps } = makeFakeDeps(root);
	deps.modelViewerUtils.export_model = async () => {
		throw new Error('casc miss');
	};

	const queuePath = path.join(root, 'manifest_queue.json');
	fs.writeFileSync(queuePath, JSON.stringify({ entries: [{ fileDataID: 1, category: 'Druid', modelName: 'Cat' }] }));

	const { index } = await batch.runManifestQueue(queuePath, deps);
	assert.equal(index.length, 0); // nothing succeeded
	assert.equal(deps.core.view.config.enableSharedChildren, true); // config still restored

	fs.rmSync(root, { recursive: true, force: true });
});
