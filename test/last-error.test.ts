import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeLastError } from "../directus-extension-backport/src/module/last-error.js";

const at = "2026-12-28T14:47:11.000Z";
const date = () => "28 Dec 2026, 15:47";
const preflight =
	"Patched modules did not load:\n" +
	"file:///opt/node/directus/node_modules/@directus/api/dist/websocket/controllers/graphql.js:20\n" +
	"var GraphQLSubscriptionController = class extends SocketController {\n" +
	"TypeError: Class extends value undefined is not a constructor or null";

describe("last error notice", () => {
	it("summarises a refused apply in one line and keeps the stack for Details", () => {
		const ids = ["GHSA-9329-5m46-qcvf", "GHSA-f3mg-j7hc-hh45", "GHSA-x3q5-23vv-x5w8"];
		const out = describeLastError({ action: "apply", at, ids, health: "rolled-back", error: preflight }, date);
		assert.equal(
			out.summary,
			"Apply of 3 backports (28 Dec 2026, 15:47) was refused and nothing was changed: Patched modules did not load",
		);
		assert.equal(out.details, preflight);
	});

	it("names a single backport and needs no Details for a one-line error", () => {
		const out = describeLastError(
			{ action: "apply", at, ids: ["GHSA-9329-5m46-qcvf"], health: "failed", error: "Health check failed: http://x/server/ping" },
			date,
		);
		assert.equal(out.summary, "Apply of GHSA-9329-5m46-qcvf (28 Dec 2026, 15:47) failed: Health check failed: http://x/server/ping");
		assert.equal(out.details, null);
	});

	it("says an apply was rolled back when the boot guard or health check undid it", () => {
		const out = describeLastError(
			{
				action: "rollback",
				at,
				ids: ["GHSA-a", "GHSA-b"],
				health: "rolled-back",
				error: "Directus did not start after 3 attempts with these backports. They were rolled back.",
			},
			date,
		);
		assert.match(out.summary, /^Apply of 2 backports \(28 Dec 2026, 15:47\) failed and was rolled back: Directus did not start/);
	});

	it("shortens a very long first line and puts the full text behind Details", () => {
		const long = `Could not resolve ${"x".repeat(400)}`;
		const out = describeLastError({ action: "apply", ids: [], health: "rolled-back", error: long }, date);
		assert.ok(out.summary.length < 280);
		assert.ok(out.summary.endsWith("…"));
		assert.equal(out.details, long);
	});
});
