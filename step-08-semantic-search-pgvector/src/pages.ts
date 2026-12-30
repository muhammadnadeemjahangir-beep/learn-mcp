import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { Auth } from "./auth.ts";
import { listCompanies, listInvitations } from "./tenant.ts";

// Names of people, companies and apps are typed by strangers, so every one is
// escaped before it goes into a page.
const escape = (text: string) =>
	text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const STYLE = `
body{font:16px/1.5 system-ui,sans-serif;max-width:26rem;margin:3rem auto;padding:0 1rem;color:#1c2430;background:#f6f7f9}
main{background:#fff;border:1px solid #d9dee6;border-radius:12px;padding:1.5rem}
[hidden]{display:none!important} h1{font-size:1.3rem;margin-top:0} label{display:block;margin:.8rem 0}
input{display:block;width:100%;box-sizing:border-box;padding:.6rem;font:inherit;border:1px solid #aab3c0;border-radius:8px}
button{font:inherit;padding:.6rem 1rem;margin:.4rem .4rem 0 0;border-radius:8px;border:1px solid #1f5fbf;background:#1f5fbf;color:#fff;cursor:pointer}
button.quiet{background:#fff;color:#1f5fbf} #message{color:#b3261e;min-height:1.5rem} code{word-break:break-all}`;

// Sends JSON to Better Auth with the signed sign-in request from this page's
// address, then goes where it says. Used by every page.
const SCRIPT = `
const message = document.getElementById("message");
async function send(path, body) {
	message.textContent = "";
	const response = await fetch("/api/auth" + path, {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json" },
		body: JSON.stringify(body),
	});
	const data = await response.json().catch(() => null);
	if (!response.ok) {
		message.textContent = response.status === 429
			? "Too many tries. Wait a minute, then try again."
			: data?.message || data?.error_description || "That didn't work. Go back to the app and connect again.";
		return null;
	}
	return data ?? {};
}
// Somebody who came to accept an invitation goes back to it, and isn't connecting an app.
const invited = location.search === "?invitations";
const query = invited ? "" : location.search.slice(1);
const withQuery = (body) => (query ? { ...body, oauth_query: query } : body);
function go(data) {
	if (data && invited) location.href = "/invitations";
	else if (data?.url) location.href = data.url;
	else if (data) message.textContent = "You are signed in. Go back to the app and connect.";
}`;

// The "Use another account" button on two of the pages.
const OTHER_ACCOUNT = `
document.getElementById("other").onclick = async () => {
	if (await send("/sign-out", {})) location.href = "/sign-in" + location.search;
};`;

function page(title: string, body: string, script: string, status = 200): Response {
	const nonce = crypto.randomUUID();
	return new Response(
		`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style nonce="${nonce}">${STYLE}</style></head><body><main><h1>${title}</h1>${body}<p id="message" role="alert"></p></main><script nonce="${nonce}">${SCRIPT}${script}</script></body></html>`,
		{
			status,
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				// Only this page's own script runs, and no other site can put the page in a frame.
				"Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
				"Referrer-Policy": "no-referrer",
				"X-Content-Type-Options": "nosniff",
			},
		},
	);
}

const problem = (text: string) => page("Please connect again", `<p>${escape(text)}</p>`, "", 400);

export function signInPage(): Response {
	return page(
		"Sign in to Stockroom Sales",
		`<form id="form">
<label id="name-row" hidden>Your name<input name="name" autocomplete="name" maxlength="80"></label>
<label>Email<input name="email" type="email" autocomplete="email" required></label>
<label>Password (10 characters or more)<input name="password" type="password" autocomplete="current-password" minlength="10" maxlength="128" required></label>
<button id="submit">Sign in</button><button type="button" class="quiet" id="switch">Create an account</button></form>`,
		`
const form = document.getElementById("form");
let creating = false;
document.getElementById("switch").onclick = () => {
	creating = !creating;
	document.getElementById("name-row").hidden = !creating;
	form.elements.name.required = creating;
	form.password.autocomplete = creating ? "new-password" : "current-password";
	document.getElementById("submit").textContent = creating ? "Create account" : "Sign in";
	document.getElementById("switch").textContent = creating ? "I have an account" : "Create an account";
};
form.onsubmit = async (event) => {
	event.preventDefault();
	const body = { email: form.email.value, password: form.password.value };
	if (creating) body.name = form.elements.name.value.trim();
	go(await send(creating ? "/sign-up/email" : "/sign-in/email", withQuery(body)));
};`,
	);
}

export async function selectCompanyPage(request: Request, auth: Auth, db: D1Database) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) return problem("You are not signed in. Go back to the app and connect again.");
	const companies = await listCompanies(db, session.user.id);
	if (!companies.length) {
		return page(
			"No company to connect",
			`<p>You are signed in as ${escape(session.user.email)}, but you don't belong to a company, so this app can't connect. Ask your company's admin to add you.</p>
<button class="quiet" id="other">Use another account</button>`,
			OTHER_ACCOUNT,
			403,
		);
	}
	return page(
		"Choose a company",
		`<p>The app will only reach the sales data of the company you choose.</p>${companies
			.map((c) => `<button data-id="${escape(c.id)}">${escape(c.name)}</button>`)
			.join("")}`,
		`
for (const button of document.querySelectorAll("[data-id]")) button.onclick = async () => {
	// Better Auth refuses a company this person doesn't belong to.
	if (await send("/organization/set-active", { organizationId: button.dataset.id }))
		go(await send("/oauth2/continue", withQuery({ postLogin: true })));
};`,
	);
}

// Where an invited person accepts. Better Auth checks again that the invitation is for
// this person's verified address and still open.
export async function invitationsPage(request: Request, auth: Auth, db: D1Database) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) return page("Your invitations", '<p>Sign in with the email address that was invited.</p>', `location.replace("/sign-in?invitations");`);
	const { email, emailVerified } = session.user;
	const other = `<p>Signed in as ${escape(email)}.</p><button class="quiet" id="other">Use another account</button>`;
	const switchAccount = `
document.getElementById("other").onclick = async () => {
	if (await send("/sign-out", {})) location.href = "/sign-in?invitations";
};`;
	// Says nothing about invitations: whoever typed this address may not own it.
	if (!emailVerified) {
		return page("Your invitations", `<p>Your email address isn't verified yet, so you can't see or accept invitations. Ask Stockroom's support to verify it.</p>${other}`, switchAccount, 403);
	}
	const invitations = await listInvitations(db, email);
	return page(
		"Your invitations",
		`${
			invitations.length
				? invitations.map((i) => `<p><b>${escape(i.name)}</b>, as ${escape(i.role)}</p><button data-id="${escape(i.id)}">Accept</button>`).join("")
				: "<p>You have no open invitations.</p>"
		}${other}`,
		`
for (const button of document.querySelectorAll("[data-id]")) button.onclick = async () => {
	if (await send("/organization/accept-invitation", { invitationId: button.dataset.id })) {
		button.disabled = true;
		message.textContent = "Accepted. Connect the app again and choose this company.";
	}
};${switchAccount}`,
	);
}

// Only the parts of the address that Better Auth signed.
async function signedQuery(request: Request, auth: Auth): Promise<URLSearchParams | null> {
	const params = new URL(request.url).searchParams;
	const signed = new Set(["sig", "ba_param", ...params.getAll("ba_param")]);
	const query = new URLSearchParams([...params].filter(([key]) => signed.has(key)));
	const { secret } = await auth.$context;
	return (await verifyOAuthQueryParams(query.toString(), secret)) ? query : null;
}

export async function consentPage(request: Request, auth: Auth, db: D1Database) {
	const query = await signedQuery(request, auth);
	if (!query) return problem("This link is too old or was changed. Go back to the app and connect again.");
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) return problem("You are not signed in. Go back to the app and connect again.");

	const clientId = query.get("client_id") ?? "";
	const app = await auth.api
		.getOAuthClientPublic({ query: { client_id: clientId }, headers: request.headers })
		.catch(() => null);
	const companies = await listCompanies(db, session.user.id);
	const company = companies.find((c) => c.id === session.session.activeOrganizationId);
	if (!app || !company) return problem("This app or company was not found. Connect again.");

	// An app chooses its own name, so also show the parts it can't fake.
	const returnTo = URL.parse(query.get("redirect_uri") ?? "");
	const goesTo = returnTo?.host || query.get("redirect_uri") || "unknown";
	const identity = clientId.startsWith("https://")
		? `Its identity comes from <b>${escape(new URL(clientId).host)}</b>.`
		: "It registered itself, so its name is not verified.";
	return page(
		"Allow this app?",
		`<p>An app that calls itself <b>${escape(app.client_name ?? "Unnamed app")}</b> wants to connect. ${identity}</p>
<p>After you choose, you go to <code>${escape(goesTo)}</code>. If you didn't start this, choose Don't allow.</p>
<p>It will be able to read the <b>sales data</b> of <b>${escape(company.name)}</b>, and to do what your role there allows.</p>
<p>Signed in as ${escape(session.user.email)}.</p>
<button id="allow">Allow</button><button class="quiet" id="deny">Don't allow</button><button class="quiet" id="other">Use another account</button>`,
		`
document.getElementById("allow").onclick = async () => go(await send("/oauth2/consent", withQuery({ accept: true })));
document.getElementById("deny").onclick = async () => go(await send("/oauth2/consent", withQuery({ accept: false })));
${OTHER_ACCOUNT}`,
	);
}
