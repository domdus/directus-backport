export type LastRun = {
	action: string;
	at?: string;
	ids?: string[];
	health?: string;
	error?: string;
};

const MAX_SUMMARY = 200;

function defaultDate(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * One line for the notice about the last failed apply or rollback. The full error (a Node stack
 * from the preflight, for example) is returned separately so the page can put it behind Details.
 */
export function describeLastError(
	last: LastRun,
	formatDate: (iso: string) => string = defaultDate,
): { summary: string; details: string | null } {
	const error = (last.error ?? "").trim();
	const lines = error.split("\n").map((line) => line.trim()).filter(Boolean);
	let reason = (lines[0] ?? "").replace(/:$/, "");
	const truncated = reason.length > MAX_SUMMARY;
	if (truncated) reason = `${reason.slice(0, MAX_SUMMARY - 1)}…`;

	const count = last.ids?.length ?? 0;
	const what = count === 1 ? last.ids![0] : count > 1 ? `${count} backports` : "backports";
	const when = last.at ? ` (${formatDate(last.at)})` : "";

	let outcome: string;
	if (last.action === "apply" && last.health === "rolled-back") {
		outcome = `Apply of ${what}${when} was refused and nothing was changed`;
	} else if (last.action === "rollback" && last.health === "rolled-back") {
		outcome = `Apply of ${what}${when} failed and was rolled back`;
	} else if (last.action === "apply") {
		outcome = `Apply of ${what}${when} failed`;
	} else {
		outcome = `Rollback of ${what}${when} failed`;
	}

	return {
		summary: reason ? `${outcome}: ${reason}` : `${outcome}.`,
		details: lines.length > 1 || truncated ? error : null,
	};
}
