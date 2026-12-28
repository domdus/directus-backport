import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { resolveNodeFile } from "../src/detect.js";

function write(file: string, content: string): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
}

/** node_modules laid out like pnpm (the official image): packages live in .pnpm, linked by name. */
function pnpmTree(): { nodeModules: string; utilsFile: string } {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "bp-detect-"));
	const nodeModules = path.join(root, "node_modules");
	const apiStore = path.join(nodeModules, ".pnpm", "@directus+api@1", "node_modules");
	const utilsStore = path.join(nodeModules, ".pnpm", "@directus+utils@1", "node_modules", "@directus", "utils");
	write(path.join(apiStore, "@directus", "api", "package.json"), '{"name":"@directus/api"}');
	write(path.join(apiStore, "@directus", "api", "dist", "app.js"), "");
	const utilsFile = path.join(utilsStore, "dist", "shared", "index.js");
	write(path.join(utilsStore, "package.json"), '{"name":"@directus/utils"}');
	write(utilsFile, "export {};");
	// The API sees utils as a sibling inside its own store folder.
	fs.symlinkSync(utilsStore, path.join(apiStore, "@directus", "utils"));
	fs.mkdirSync(path.join(nodeModules, "@directus"), { recursive: true });
	fs.symlinkSync(path.join(apiStore, "@directus", "api"), path.join(nodeModules, "@directus", "api"));
	return { nodeModules, utilsFile };
}

describe("resolveNodeFile", () => {
	it("finds a dependency of the API that is not linked at the top", () => {
		const { nodeModules, utilsFile } = pnpmTree();
		assert.equal(resolveNodeFile(nodeModules, "@directus/utils/dist/shared/index.js"), fs.realpathSync(utilsFile));
	});

	it("prefers the copy the API loads over a different top-level copy", () => {
		const { nodeModules, utilsFile } = pnpmTree();
		write(path.join(nodeModules, "@directus", "utils", "package.json"), '{"name":"@directus/utils","version":"other"}');
		write(path.join(nodeModules, "@directus", "utils", "dist", "shared", "index.js"), "export const other = 1;");
		assert.equal(resolveNodeFile(nodeModules, "@directus/utils/dist/shared/index.js"), fs.realpathSync(utilsFile));
	});

	it("still resolves API files and refuses unknown ones", () => {
		const { nodeModules } = pnpmTree();
		assert.match(resolveNodeFile(nodeModules, "@directus/api/dist/app.js"), /app\.js$/);
		assert.throws(() => resolveNodeFile(nodeModules, "@directus/utils/dist/missing.js"), /Could not resolve/);
	});
});
