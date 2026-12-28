/**
 * Overlays for the Directus advisories published on 2026-12-09 (fixed in 12.6.1 / 12.7.0).
 *
 * BP_TREES points at one folder per pin holding the published packages, unpacked from npm:
 *   <BP_TREES>/<pin>/api    @directus/api at the version directus@<pin> depends on
 *   <BP_TREES>/<pin>/utils  @directus/utils at the version that API depends on
 *
 *   BP_TREES=/path/to/trees node scripts/gen-2026-12-ghsas.mjs
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const CATALOG = path.resolve(import.meta.dirname, "../catalog");
const TREES = process.env.BP_TREES;
if (!TREES) {
	console.error("Set BP_TREES to the folder with <pin>/api and <pin>/utils.");
	process.exit(2);
}

const sha = (s) => createHash("sha256").update(s).digest("hex");
const read = (pin, pkg, rel) => fs.readFileSync(path.join(TREES, pin, pkg, "dist", rel), "utf8");

function apply(src, replace) {
	let next = src;
	for (const { from, to } of replace) {
		const n = next.split(from).length - 1;
		if (n !== 1) throw new Error(`from matched ${n} times:\n${from.slice(0, 240)}`);
		next = next.split(from).join(to);
	}
	if (next === src) throw new Error("no changes");
	return next;
}

function writeOverlay(id, pin, entries) {
	const dir = path.join(CATALOG, "patches", id);
	fs.mkdirSync(dir, { recursive: true });
	let yaml = "";
	for (const { pkg, file, replace } of entries) {
		const src = read(pin, pkg, file);
		const after = apply(src, replace);
		yaml += `- file: ${JSON.stringify(`@directus/${pkg}/dist/${file}`)}\n`;
		yaml += `  before_sha256: ${JSON.stringify(sha(src))}\n`;
		yaml += `  after_sha256: ${JSON.stringify(sha(after))}\n`;
		yaml += "  replace:\n";
		for (const r of replace) {
			yaml += `    - from: ${JSON.stringify(r.from)}\n`;
			yaml += `      to: ${JSON.stringify(r.to)}\n`;
		}
	}
	fs.writeFileSync(path.join(dir, pin === "11.17.4" ? "targets.yml" : `${pin}.yml`), yaml);
	console.log(id, pin, "ok", entries.length, "file(s)");
}

// ---------------------------------------------------------------------------------------------
// GHSA-9329-5m46-qcvf: $NOW() adjustment regex backtracks (unauthenticated DoS)
// Upstream: packages/utils/shared/adjust-date.ts in #28521. Same pattern, same 64-char cap.
// ---------------------------------------------------------------------------------------------
const OLD_NOW = "/^(-?(?:\\d+)?\\.?\\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|months?|mth|mo|years?|yrs?|y)?$/i";
const NEW_NOW = "/^(-?(?:\\d+(?:\\.\\d+)?|\\.\\d+)) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|months?|mth|mo|years?|yrs?|y)?$/i";

writeOverlay("GHSA-9329-5m46-qcvf", "9.26.0", [
	{
		pkg: "utils",
		file: "shared/adjust-date.js",
		replace: [
			{
				from: "export function adjustDate(date, adjustment) {\n    date = clone(date);",
				to: "export function adjustDate(date, adjustment) {\n    if (adjustment.length > 64) {\n        return;\n    }\n    date = clone(date);",
			},
			{ from: `const match = ${OLD_NOW}.exec(adjustment);`, to: `const match = ${NEW_NOW}.exec(adjustment);` },
		],
	},
]);
writeOverlay("GHSA-9329-5m46-qcvf", "10.13.4", [
	{
		pkg: "utils",
		file: "shared/index.js",
		replace: [
			{
				from: "function adjustDate(date, adjustment) {\n  date = clone(date);",
				to: "function adjustDate(date, adjustment) {\n  if (adjustment.length > 64) {\n    return;\n  }\n  date = clone(date);",
			},
			{ from: `const match = ${OLD_NOW}.exec(\n    adjustment\n  );`, to: `const match = ${NEW_NOW}.exec(\n    adjustment\n  );` },
		],
	},
]);
writeOverlay("GHSA-9329-5m46-qcvf", "11.17.4", [
	{
		pkg: "utils",
		file: "shared/index.js",
		replace: [
			{
				from: "function adjustDate(date, adjustment) {\n\tdate = clone(date);",
				to: "function adjustDate(date, adjustment) {\n\tif (adjustment.length > 64) return;\n\tdate = clone(date);",
			},
			{ from: `const match = ${OLD_NOW}.exec(adjustment);`, to: `const match = ${NEW_NOW}.exec(adjustment);` },
		],
	},
]);

// ---------------------------------------------------------------------------------------------
// GHSA-vxm6-54v8-hq4c: "ends with" validation regex is quadratic
// Upstream: packages/utils/shared/generate-joi.ts in #28521. Drop the leading `.*`.
// ---------------------------------------------------------------------------------------------
const OLD_ENDS = "new RegExp(`.*${escapeRegExp(compareValue)}$`";
const NEW_ENDS = "new RegExp(`${escapeRegExp(compareValue)}$`";
const endsWith = (anchors) => anchors.map((from) => ({ from, to: from.split(OLD_ENDS).join(NEW_ENDS) }));

writeOverlay("GHSA-vxm6-54v8-hq4c", "9.26.0", [
	{
		pkg: "utils",
		file: "shared/generate-joi.js",
		replace: endsWith([
			`${OLD_ENDS}), {\n                    name: 'ends_with',\n                });`,
			`${OLD_ENDS}), {\n                    name: 'ends_with',\n                    invert: true,`,
		]),
	},
]);
writeOverlay("GHSA-vxm6-54v8-hq4c", "10.13.4", [
	{
		pkg: "utils",
		file: "shared/index.js",
		replace: endsWith([
			`${OLD_ENDS}), {\n          name: "ends_with"`,
			`${OLD_ENDS}), {\n          name: "nends_with"`,
			`${OLD_ENDS}, "i"), {\n          name: "iends_with"`,
			`${OLD_ENDS}, "i"), {\n          name: "niends_with"`,
		]),
	},
]);
writeOverlay("GHSA-vxm6-54v8-hq4c", "11.17.4", [
	{
		pkg: "utils",
		file: "shared/index.js",
		replace: endsWith([
			`/* @__PURE__ */ ${OLD_ENDS}), { name: "ends_with" });`,
			`/* @__PURE__ */ ${OLD_ENDS}), {\n\t\t\tname: "nends_with",`,
			`${OLD_ENDS}, "i"), { name: "iends_with" });`,
			`${OLD_ENDS}, "i"), {\n\t\t\tname: "niends_with",`,
		]),
	},
]);

// ---------------------------------------------------------------------------------------------
// GHSA-mcgv-x48q-r8xf: quadratic logical-operator normalization (11.5.0+, unauthenticated DoS)
// Upstream: packages/utils/shared/parse-filter.ts in #28521 (wrapField).
// ---------------------------------------------------------------------------------------------
writeOverlay("GHSA-mcgv-x48q-r8xf", "11.17.4", [
	{
		pkg: "utils",
		file: "shared/index.js",
		replace: [
			{
				from: [
					"\telse if (key.startsWith(\"_\")) return filter;",
					"\telse {",
					"\t\tconst childResult = shiftLogicalOperatorsUp(filter[key]);",
					"\t\tconst childKey = Object.keys(childResult)[0];",
					"\t\tif (!childKey) return { [key]: childResult };",
					"\t\tif (logicalFilterOperators.includes(childKey)) return shiftLogicalOperatorsUp({ [childKey]: childResult[childKey].map((nestedFilter) => ({ [key]: nestedFilter })) });",
					"\t\treturn { [key]: childResult };",
					"\t}",
					"}",
				].join("\n"),
				to: [
					"\tif (key.startsWith(\"_\")) return filter;",
					"\treturn wrapField(key, shiftLogicalOperatorsUp(filter[key]));",
					"}",
					"/**",
					"* Wrap an already shifted filter in a field, pushing the field below any logical operators at its",
					"* top. Only those operators are walked: shifting the wrapped result again would re-walk the whole",
					"* subtree once per level of nesting.",
					"*/",
					"function wrapField(key, shifted) {",
					"\tconst childKey = Object.keys(shifted)[0];",
					"\tif (childKey && logicalFilterOperators.includes(childKey)) return { [childKey]: shifted[childKey].map((nestedFilter) => wrapField(key, nestedFilter)) };",
					"\treturn { [key]: shifted };",
					"}",
				].join("\n"),
			},
		],
	},
]);

// ---------------------------------------------------------------------------------------------
// GHSA-x3q5-23vv-x5w8: unbounded $CURRENT_* path resolution in filters
// Upstream: packages/utils/shared/get-with-arrays.ts + api/src/utils/sanitize-query.ts in #28521.
// 9.26.0 is outside the published range but has the same recursion, without needing a login
// (see the catalog note). Its array handling is kept as it was.
// ---------------------------------------------------------------------------------------------
writeOverlay("GHSA-x3q5-23vv-x5w8", "9.26.0", [
	{
		pkg: "utils",
		file: "shared/get-with-arrays.js",
		replace: [
			{
				from: [
					"export function get(object, path, defaultValue) {",
					"    let key = path.split('.')[0];",
					"    const follow = path.split('.').slice(1);",
					"    if (key.includes(':'))",
					"        key = key.split(':')[0];",
					"    const result = Array.isArray(object) ? object.map((entry) => entry?.[key]).filter((entry) => entry) : object?.[key];",
					"    if (follow.length > 0) {",
					"        return get(result, follow.join('.'), defaultValue);",
					"    }",
					"    return result ?? defaultValue;",
					"}",
				].join("\n"),
				to: [
					"export function get(object, path, defaultValue) {",
					"    // Split once and walk iteratively: the path comes from the caller, and re-splitting per level",
					"    // is quadratic in its length. Deeper than 25 segments resolves to the default, as upstream.",
					"    const segments = path.split('.');",
					"    if (segments.length > 25)",
					"        return defaultValue;",
					"    let result = object;",
					"    for (const segment of segments) {",
					"        let key = segment;",
					"        if (key.includes(':'))",
					"            key = key.split(':')[0];",
					"        result = Array.isArray(result) ? result.map((entry) => entry?.[key]).filter((entry) => entry) : result?.[key];",
					"    }",
					"    return result ?? defaultValue;",
					"}",
				].join("\n"),
			},
		],
	},
]);
writeOverlay("GHSA-x3q5-23vv-x5w8", "11.17.4", [
	{
		pkg: "utils",
		file: "shared/index.js",
		replace: [
			{
				from: [
					"function get(object, path, defaultValue) {",
					"\tlet key = path.split(\".\")[0];",
					"\tconst follow = path.split(\".\").slice(1);",
					"\tif (key.includes(\":\")) key = key.split(\":\")[0];",
					"\tconst result = Array.isArray(object) ? getArrayResult(object, key) : object?.[key];",
					"\tif (result !== void 0 && follow.length > 0) return get(result, follow.join(\".\"), defaultValue);",
					"\treturn result ?? defaultValue;",
					"}",
				].join("\n"),
				to: [
					"function get(object, path, defaultValue) {",
					"\tconst segments = path.split(\".\");",
					"\tif (segments.length > 25) return defaultValue;",
					"\tlet current = object;",
					"\tfor (const segment of segments) {",
					"\t\tif (current === void 0 || current === null) return defaultValue;",
					"\t\tconst key = segment.split(\":\")[0];",
					"\t\tcurrent = Array.isArray(current) ? getArrayResult(current, key) : current[key];",
					"\t}",
					"\treturn current ?? defaultValue;",
					"}",
				].join("\n"),
			},
		],
	},
	{
		pkg: "api",
		file: "utils/sanitize-query.js",
		replace: [
			{
				from: 'import { splitFields } from "./split-fields.js";',
				to: 'import { splitFields } from "./split-fields.js";\nimport { getFieldRelationalDepth } from "./get-field-relational-depth.js";',
			},
			{
				from: "\t\t\tconst dynamicVariableContext = extractRequiredDynamicVariableContext(filters);\n",
				to: [
					"\t\t\tconst dynamicVariableContext = extractRequiredDynamicVariableContext(filters);",
					"\t\t\tconst maxRelationalDepth = Number(useEnv()[\"MAX_RELATIONAL_DEPTH\"]) > 2 ? Number(useEnv()[\"MAX_RELATIONAL_DEPTH\"]) : 2;",
					"\t\t\tfor (const paths of Object.values(dynamicVariableContext)) for (const path of paths) if (getFieldRelationalDepth(path) > maxRelationalDepth) throw new InvalidQueryError({ reason: \"Max relational depth exceeded\" });",
					"",
				].join("\n"),
			},
		],
	},
]);

// ---------------------------------------------------------------------------------------------
// GHSA-rg58-6fqv-qrqw: WebSocket messages bounded only by ws's 100 MiB default
// Upstream: api/src/websocket/controllers/base.ts in #28521 (maxPayload = MAX_PAYLOAD_SIZE).
// ---------------------------------------------------------------------------------------------
writeOverlay("GHSA-rg58-6fqv-qrqw", "10.13.4", [
	{
		pkg: "api",
		file: "websocket/controllers/base.js",
		replace: [
			{ from: "import cookie from 'cookie';", to: "import cookie from 'cookie';\nimport bytes from 'bytes';" },
			{
				from: "        this.server = new WebSocketServer({\n            noServer: true,",
				to: "        const maxPayload = bytes.parse(useEnv()['MAX_PAYLOAD_SIZE'] ?? '1mb');\n        this.server = new WebSocketServer({\n            noServer: true,\n            ...(Number.isFinite(maxPayload) && maxPayload > 0 ? { maxPayload } : {}),",
			},
		],
	},
]);
writeOverlay("GHSA-rg58-6fqv-qrqw", "11.17.4", [
	{
		pkg: "api",
		file: "websocket/controllers/base.js",
		replace: [
			{ from: 'import cookie from "cookie";', to: 'import cookie from "cookie";\nimport bytes from "bytes";' },
			{
				from: "\t\tthis.server = new WebSocketServer({\n\t\t\tnoServer: true,",
				to: "\t\tconst maxPayload = bytes.parse(useEnv()[\"MAX_PAYLOAD_SIZE\"] ?? \"1mb\");\n\t\tthis.server = new WebSocketServer({\n\t\t\tnoServer: true,\n\t\t\t...Number.isFinite(maxPayload) && maxPayload > 0 ? { maxPayload } : {},",
			},
		],
	},
]);

// ---------------------------------------------------------------------------------------------
// GHSA-mwp7-5r98-862p: sandbox request scopes not enforced on redirects
// Upstream: api/src/extensions/lib/sandbox/sdk/generators/request.ts in #28457.
// ---------------------------------------------------------------------------------------------
writeOverlay("GHSA-mwp7-5r98-862p", "10.13.4", [
	{
		pkg: "api",
		file: "extensions/lib/sandbox/sdk/generators/request.js",
		replace: [
			{
				from: "            headers: headersCopied ?? {},\n        });",
				to: [
					"            headers: headersCopied ?? {},",
					"            beforeRedirect: (redirectOptions) => {",
					"                const redirectUrl = String(redirectOptions.href);",
					"                const redirectAllowed = permissions.urls.some((urlScope) => globToRegExp(urlScope).test(redirectUrl));",
					"                if (redirectAllowed === false) {",
					"                    throw new Error(`No permission to request \"${redirectUrl}\"`);",
					"                }",
					"            },",
					"        });",
				].join("\n"),
			},
		],
	},
]);
writeOverlay("GHSA-mwp7-5r98-862p", "11.17.4", [
	{
		pkg: "api",
		file: "extensions/lib/sandbox/sdk/generators/request.js",
		replace: [
			{
				from: "\t\t\theaders: headersCopied ?? {}\n\t\t});",
				to: [
					"\t\t\theaders: headersCopied ?? {},",
					"\t\t\tbeforeRedirect: (redirectOptions) => {",
					"\t\t\t\tconst redirectUrl = String(redirectOptions.href);",
					"\t\t\t\tif (permissions.urls.some((urlScope) => globToRegExp(urlScope).test(redirectUrl)) === false) throw new Error(`No permission to request \"${redirectUrl}\"`);",
					"\t\t\t}",
					"\t\t});",
				].join("\n"),
			},
		],
	},
]);

// ---------------------------------------------------------------------------------------------
// GHSA-mx4v-3x73-73jq: relative SSO redirect normalising to a protocol-relative URL (11.16.1+)
// Upstream: api/src/auth/utils/resolve-login-redirect.ts in #28456. The app-side half is in the
// admin app bundle, which this catalog does not patch; the API half covers the SSO callback.
// ---------------------------------------------------------------------------------------------
writeOverlay("GHSA-mx4v-3x73-73jq", "11.17.4", [
	{
		pkg: "api",
		file: "auth/utils/resolve-login-redirect.js",
		replace: [
			{
				from: '\t\tif (dummyProtocol !== parsedRelativeURL.protocol || dummyHost !== parsedRelativeURL.host) throw new Error("Relative URL mismatch");\n',
				to: '\t\tif (dummyProtocol !== parsedRelativeURL.protocol || dummyHost !== parsedRelativeURL.host) throw new Error("Relative URL mismatch");\n\t\tif (parsedRelativeURL.pathname.startsWith("//")) throw new Error("Protocol-relative path");\n',
			},
		],
	},
]);

// ---------------------------------------------------------------------------------------------
// GHSA-f3mg-j7hc-hh45: subscription delete events sent without read permission
// Upstream: #28522 (validate-subscription-access.ts, subscribe.ts, graphql/subscription.ts,
// items.ts). 10.13.4 has no policies: the same rules are checked against
// accountability.permissions, the per-role permission list that build carries.
// ---------------------------------------------------------------------------------------------
const helpers10 = `
const COLLECTIONS_WITHOUT_FILTER = ['directus_collections', 'directus_fields', 'directus_relations'];
function readPermissionsFor(accountability, collection) {
    return (accountability?.permissions ?? []).filter((permission) => permission.collection === collection && permission.action === 'read');
}
/**
 * Read access to the collection a subscription targets, and to the item where it can still be
 * checked. Backport of GHSA-f3mg-j7hc-hh45 (Directus 12.7.0).
 */
export async function validateSubscriptionAccess({ accountability, collection, event, item }, schema) {
    if (accountability?.admin === true)
        return;
    if (!accountability || readPermissionsFor(accountability, collection).length === 0) {
        throw new ForbiddenError();
    }
    const validateItem = item !== undefined && event !== 'create' && !COLLECTIONS_WITHOUT_FILTER.includes(collection);
    if (validateItem) {
        const authorizationService = new AuthorizationService({ accountability, schema, knex: getDatabase() });
        await authorizationService.checkAccess('read', collection, item);
    }
    if (event === 'delete')
        validateDeleteRules({ accountability, collection, itemScoped: item !== undefined }, schema);
}
/**
 * A deleted item can no longer be checked against row rules, so delete events need read access to
 * the primary key and, unless the subscription names one item, no row rules at all.
 */
export async function validateDeleteEventAccess({ accountability, collection, itemScoped }, schema) {
    if (accountability?.admin === true)
        return;
    if (!accountability || readPermissionsFor(accountability, collection).length === 0) {
        throw new ForbiddenError();
    }
    validateDeleteRules({ accountability, collection, itemScoped }, schema);
}
function validateDeleteRules({ accountability, collection, itemScoped }, schema) {
    if (COLLECTIONS_WITHOUT_FILTER.includes(collection)) {
        throw new ForbiddenError();
    }
    const permissions = readPermissionsFor(accountability, collection);
    const primaryKeyField = schema.collections[collection]?.primary;
    const canReadPrimaryKey = permissions.some((permission) => permission.fields?.includes('*') || (primaryKeyField !== undefined && permission.fields?.includes(primaryKeyField)));
    if (!canReadPrimaryKey) {
        throw new ForbiddenError();
    }
    if (itemScoped)
        return;
    if (permissions.some((permission) => permission.permissions !== null && permission.permissions !== undefined && Object.keys(permission.permissions).length > 0)) {
        throw new ForbiddenError();
    }
}
/**
 * Relations through the RelationsService, which only returns relations on collections and fields
 * the accountability can read.
 */
async function getRelationsPayload(accountability, schema, event) {
    const service = new RelationsService({ schema, accountability });
    if (event?.action === 'create' || event?.action === 'update') {
        const keys = (event.action === 'create' ? [event.key] : event.keys).map(String);
        const relations = await service.readAll();
        return relations.filter((relation) => relation.meta && keys.includes(String(relation.meta.id)));
    }
    // delete events are only dispatched to admins, see validateDeleteEventAccess
    if (event?.action === 'delete')
        return event.payload;
    return service.readAll();
}`;

writeOverlay("GHSA-f3mg-j7hc-hh45", "10.13.4", [
	{
		pkg: "api",
		file: "websocket/utils/items.js",
		replace: [
			{
				from: "import { InvalidPayloadError } from '@directus/errors';\nimport { CollectionsService, FieldsService, MetaService } from '../../services/index.js';\nimport { getService } from '../../utils/get-service.js';",
				to: `import { ForbiddenError, InvalidPayloadError } from '@directus/errors';\nimport { CollectionsService, FieldsService, MetaService } from '../../services/index.js';\nimport { getService } from '../../utils/get-service.js';\nimport { AuthorizationService } from '../../services/authorization.js';\nimport { RelationsService } from '../../services/relations.js';\nimport getDatabase from '../../database/index.js';${helpers10}`,
			},
			{
				from: "        case 'directus_relations':\n            result['data'] = event?.payload;",
				to: "        case 'directus_relations':\n            result['data'] = await getRelationsPayload(accountability, schema, event);",
			},
		],
	},
	{
		pkg: "api",
		file: "websocket/handlers/subscribe.js",
		replace: [
			{
				from: "import { getPayload } from '../utils/items.js';",
				to: "import { getPayload, validateDeleteEventAccess, validateSubscriptionAccess } from '../utils/items.js';",
			},
			{
				from: [
					"                client.accountability = await refreshAccountability(client.accountability);",
					"                const result = await getPayload(subscription, client.accountability, schema, event);",
				].join("\n"),
				to: [
					"                client.accountability = await refreshAccountability(client.accountability);",
					"                // delete events carry no data getPayload could check, so check them here",
					"                if (event.action === 'delete') {",
					"                    await validateDeleteEventAccess({ accountability: client.accountability, collection: subscription.collection, itemScoped: 'item' in subscription }, schema);",
					"                }",
					"                const result = await getPayload(subscription, client.accountability, schema, event);",
				].join("\n"),
			},
			{
				from: [
					"            catch (err) {",
					"                handleWebSocketError(client, err, 'subscribe');",
					"            }",
					"        }",
					"    }",
				].join("\n"),
				to: [
					"            catch (err) {",
					"                // a permission error would leak that the event happened",
					"                if (err?.code === 'FORBIDDEN')",
					"                    continue;",
					"                handleWebSocketError(client, err, 'subscribe');",
					"            }",
					"        }",
					"    }",
				].join("\n"),
			},
			{
				from: "                if ('item' in message)\n                    subscription.item = String(message.item);",
				to: [
					"                if ('item' in message)",
					"                    subscription.item = String(message.item);",
					"                // subscriptions to one event skip getPayload below, so check access here",
					"                if (subscription.event !== undefined) {",
					"                    await validateSubscriptionAccess({ accountability, collection, event: subscription.event, item: subscription.item }, schema);",
					"                }",
				].join("\n"),
			},
		],
	},
	{
		pkg: "api",
		file: "services/graphql/subscription.js",
		replace: [
			{
				from: "import { getPayload } from '../../websocket/utils/items.js';",
				to: "import { getPayload, validateDeleteEventAccess } from '../../websocket/utils/items.js';",
			},
			{
				from: "            if (eventData['action'] === 'delete') {\n                // we have no data to send besides the key\n",
				to: [
					"            if (eventData['action'] === 'delete') {",
					"                try {",
					"                    await validateDeleteEventAccess({ accountability, collection: eventData['collection'], itemScoped: false }, schema);",
					"                }",
					"                catch {",
					"                    // dont notify the subscription of permission errors",
					"                    continue;",
					"                }",
					"                // we have no data to send besides the key",
					"",
				].join("\n"),
			},
		],
	},
]);

const helpers11 = `
const COLLECTIONS_WITHOUT_FILTER = [
	"directus_collections",
	"directus_fields",
	"directus_relations"
];
/**
* Read access to the collection a subscription targets, and to the item where it can still be
* checked. Backport of GHSA-f3mg-j7hc-hh45 (Directus 12.7.0).
*/
async function validateSubscriptionAccess({ accountability, collection, event, item }, schema) {
	if (accountability?.admin === true) return;
	if (!accountability) throw new ForbiddenError();
	const context = {
		knex: database_default(),
		schema
	};
	const validateItem = item !== void 0 && event !== "create" && !COLLECTIONS_WITHOUT_FILTER.includes(collection);
	await validateAccess({
		accountability,
		action: "read",
		collection,
		...validateItem ? { primaryKeys: [item] } : {}
	}, context);
	if (event === "delete") await validateDeleteRules({
		accountability,
		collection,
		itemScoped: item !== void 0
	}, context);
}
/**
* A deleted item can no longer be checked against row rules, so delete events need read access to
* the primary key and, unless the subscription names one item, no row rules at all.
*/
async function validateDeleteEventAccess({ accountability, collection, itemScoped }, schema) {
	if (accountability?.admin === true) return;
	if (!accountability) throw new ForbiddenError();
	const context = {
		knex: database_default(),
		schema
	};
	await validateAccess({
		accountability,
		action: "read",
		collection
	}, context);
	await validateDeleteRules({
		accountability,
		collection,
		itemScoped
	}, context);
}
async function validateDeleteRules({ accountability, collection, itemScoped }, context) {
	if (COLLECTIONS_WITHOUT_FILTER.includes(collection)) throw new ForbiddenError({ reason: \`Only admins can subscribe to delete events of "\${collection}"\` });
	const policies = await fetchPolicies(accountability, context);
	const permissions = await fetchPermissions({
		action: "read",
		policies,
		collections: [collection],
		accountability
	}, context);
	const primaryKeyField = context.schema.collections[collection]?.primary;
	if (!permissions.some((permission) => permission.fields?.includes("*") || primaryKeyField !== void 0 && permission.fields?.includes(primaryKeyField))) throw new ForbiddenError({ reason: \`Delete events of "\${collection}" require read access to the primary key field\` });
	if (itemScoped) return;
	if (permissions.some((permission) => hasItemPermissions(permission))) throw new ForbiddenError({ reason: \`Delete events of "\${collection}" require read access to every item in the collection\` });
}
/**
* Relations through the RelationsService, which only returns relations on collections and fields
* the accountability can read.
*/
async function getRelationsPayload(accountability, schema, event) {
	const service = new RelationsService({
		schema,
		accountability
	});
	if (event?.action === "create" || event?.action === "update") {
		const keys = (event.action === "create" ? [event.key] : event.keys).map(String);
		return (await service.readAll()).filter((relation) => relation.meta && keys.includes(String(relation.meta.id)));
	}
	if (event?.action === "delete") return event.payload;
	return service.readAll();
}`;

writeOverlay("GHSA-f3mg-j7hc-hh45", "11.17.4", [
	{
		pkg: "api",
		file: "websocket/utils/items.js",
		replace: [
			{
				from: 'import { InvalidPayloadError } from "@directus/errors";\n',
				to: [
					'import { ForbiddenError, InvalidPayloadError } from "@directus/errors";',
					'import { RelationsService } from "../../services/relations.js";',
					'import database_default from "../../database/index.js";',
					'import { fetchPermissions } from "../../permissions/lib/fetch-permissions.js";',
					'import { fetchPolicies } from "../../permissions/lib/fetch-policies.js";',
					'import { hasItemPermissions } from "../../permissions/modules/process-ast/utils/has-item-permissions.js";',
					'import { validateAccess } from "../../permissions/modules/validate-access/validate-access.js";',
					"",
				].join("\n"),
			},
			{
				from: '\t\tcase "directus_relations":\n\t\t\tresult["data"] = event?.payload;',
				to: '\t\tcase "directus_relations":\n\t\t\tresult["data"] = await getRelationsPayload(accountability, schema, event);',
			},
			{
				from: "//#region src/websocket/utils/items.ts\n",
				to: `//#region src/websocket/utils/items.ts${helpers11}\n`,
			},
			{
				from: "export { getCollectionPayload, getFieldsPayload, getItemsPayload, getPayload };",
				to: "export { getCollectionPayload, getFieldsPayload, getItemsPayload, getPayload, validateDeleteEventAccess, validateSubscriptionAccess };",
			},
		],
	},
	{
		pkg: "api",
		file: "websocket/handlers/subscribe.js",
		replace: [
			{
				from: 'import { getPayload } from "../utils/items.js";',
				to: 'import { getPayload, validateDeleteEventAccess, validateSubscriptionAccess } from "../utils/items.js";',
			},
			{
				from: [
					"\t\t\ttry {",
					"\t\t\t\tconst result = await getPayload(subscription, client.accountability, schema, event);",
				].join("\n"),
				to: [
					"\t\t\ttry {",
					"\t\t\t\tif (event.action === \"delete\") await validateDeleteEventAccess({",
					"\t\t\t\t\taccountability: client.accountability,",
					"\t\t\t\t\tcollection: subscription.collection,",
					"\t\t\t\t\titemScoped: \"item\" in subscription",
					"\t\t\t\t}, schema);",
					"\t\t\t\tconst result = await getPayload(subscription, client.accountability, schema, event);",
				].join("\n"),
			},
			{
				from: "\t\t\t} catch (err) {\n\t\t\t\thandleWebSocketError(client, err, \"subscribe\");\n\t\t\t}\n\t\t}\n\t}",
				to: "\t\t\t} catch (err) {\n\t\t\t\tif (err?.code === \"FORBIDDEN\") continue;\n\t\t\t\thandleWebSocketError(client, err, \"subscribe\");\n\t\t\t}\n\t\t}\n\t}",
			},
			{
				from: '\t\t\tif ("item" in message) subscription.item = String(message.item);',
				to: [
					'\t\t\tif ("item" in message) subscription.item = String(message.item);',
					"\t\t\tif (subscription.event !== void 0) await validateSubscriptionAccess({",
					"\t\t\t\taccountability,",
					"\t\t\t\tcollection,",
					"\t\t\t\tevent: subscription.event,",
					"\t\t\t\titem: subscription.item",
					"\t\t\t}, schema);",
				].join("\n"),
			},
		],
	},
	{
		pkg: "api",
		file: "services/graphql/subscription.js",
		replace: [
			{
				from: 'import { getPayload } from "../../websocket/utils/items.js";',
				to: 'import { getPayload, validateDeleteEventAccess } from "../../websocket/utils/items.js";',
			},
			{
				from: [
					'\t\t\tif (eventData["action"] === "delete") for (const key of eventData.keys) yield { [event]: {',
					"\t\t\t\tkey,",
					"\t\t\t\tdata: null,",
					'\t\t\t\tevent: eventData["action"]',
					"\t\t\t} };",
				].join("\n"),
				to: [
					'\t\t\tif (eventData["action"] === "delete") {',
					"\t\t\t\ttry {",
					"\t\t\t\t\tawait validateDeleteEventAccess({",
					"\t\t\t\t\t\taccountability: gql.accountability,",
					'\t\t\t\t\t\tcollection: eventData["collection"],',
					"\t\t\t\t\t\titemScoped: false",
					"\t\t\t\t\t}, schema);",
					"\t\t\t\t} catch {",
					"\t\t\t\t\tcontinue;",
					"\t\t\t\t}",
					"\t\t\t\tfor (const key of eventData.keys) yield { [event]: {",
					"\t\t\t\t\tkey,",
					"\t\t\t\t\tdata: null,",
					'\t\t\t\t\tevent: eventData["action"]',
					"\t\t\t\t} };",
					"\t\t\t}",
				].join("\n"),
			},
		],
	},
]);
