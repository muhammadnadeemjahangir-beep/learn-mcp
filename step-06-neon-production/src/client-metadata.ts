import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

// An AI app can identify itself with a web address (a Client ID Metadata
// Document). Fetching an address a stranger chose is risky, and a Worker can't
// check which computer a name really leads to, so only these hosts are fetched.
const ALLOWED_HOSTS = new Set(["claude.ai", "claude.com", "chatgpt.com"]);

export function isMetadataUrlAllowed(address: string): boolean {
	const url = URL.parse(address);
	return url?.protocol === "https:" && url.port === "" && ALLOWED_HOSTS.has(url.hostname);
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

// Better Auth adds its own 5-second and 5 KB limits around this.
export const fetchClientMetadata: ClientMetadataResourceFetch = async (input, init) => {
	const request = new Request(input, { ...init, redirect: "manual" });
	// Better Auth also fetches an app's keys with this, so check the host here too.
	if (!isMetadataUrlAllowed(request.url)) throw new Error("Client metadata host is not allowed");
	const response = await fetch(request);
	// A redirect could lead to a host that isn't on the list. 304 is not a
	// redirect: it means "your copy is still good", so it goes through.
	if (REDIRECTS.has(response.status)) throw new Error("Client metadata must not redirect");
	return response;
};
