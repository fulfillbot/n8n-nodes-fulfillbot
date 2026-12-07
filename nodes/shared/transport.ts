import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	INode,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

export const CREDENTIAL_NAME = 'fulfillbotApi';

export type ApiContext =
	| IExecuteFunctions
	| IHookFunctions
	| ILoadOptionsFunctions
	| IWebhookFunctions;

export interface ApiRequest {
	method: IHttpRequestMethods;
	/** Path below the base URL, for example /orders */
	path: string;
	qs?: IDataObject;
	body?: IDataObject;
	idempotencyKey?: string;
	itemIndex?: number;
	/** Milliseconds before we give up on an answer */
	timeout?: number;
	/** How to wait when the API asks us to slow down; without it a rate limit is an error */
	wait?: (ms: number) => Promise<void>;
}

export interface ApiEnvelope {
	data: IDataObject | IDataObject[];
	meta?: { pageCount: number };
}

interface ApiFailure {
	error?: string;
	code?: string;
	details?: Array<{ path: string; message: string }>;
}

/** What the user can do about an error, by our stable error code. */
const HINTS: Readonly<Record<string, string>> = {
	invalid_api_key:
		'The key is wrong or was revoked. Create a new one in the Fulfillbot portal under Settings > API access.',
	insufficient_scope:
		'Create an API key with "Full access" in the Fulfillbot portal under Settings > API access, and use it in this credential.',
	api_not_enabled: 'Request API access in the Fulfillbot portal under Settings > API access.',
	account_on_hold: 'Your Fulfillbot account is on hold. Contact your account manager.',
	rate_limited:
		'You reached the limit for a minute or for a day. Wait, or process fewer items at a time.',
	idempotency_key_reused:
		'An earlier attempt may have gone through, so check in Fulfillbot first. If you set your own Idempotency Key, use another one for other data.',
	request_in_progress:
		'An earlier attempt may have gone through. Check in Fulfillbot before you run this again.',
};

function failureOf(body: unknown): ApiFailure {
	return body !== null && typeof body === 'object' ? (body as ApiFailure) : {};
}

function toApiError(
	node: INode,
	statusCode: number,
	body: unknown,
	itemIndex?: number,
): NodeApiError {
	const { error, code, details = [] } = failureOf(body);
	const description = [
		...details.map(({ path, message }) => (path ? `${path}: ${message}` : message)),
		...(code && HINTS[code] ? [HINTS[code]] : []),
	].join('\n');
	return new NodeApiError(node, { ...failureOf(body) } as JsonObject, {
		message: error ?? `Fulfillbot answered with HTTP ${statusCode}`,
		description: description || (code ? `Error code: ${code}` : undefined),
		httpCode: String(statusCode),
		itemIndex,
	});
}

interface ApiAnswer {
	statusCode: number;
	body: unknown;
	headers?: IDataObject;
}

async function send(context: ApiContext, request: ApiRequest): Promise<ApiAnswer> {
	const { baseUrl } = await context.getCredentials<{ baseUrl: string }>(CREDENTIAL_NAME);
	try {
		return await context.helpers.httpRequestWithAuthentication.call(context, CREDENTIAL_NAME, {
			method: request.method,
			url: `${baseUrl.replace(/\/+$/, '')}${request.path}`,
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
			...(request.timeout ? { timeout: request.timeout } : {}),
			...(request.qs ? { qs: request.qs } : {}),
			...(request.body ? { body: request.body } : {}),
			...(request.idempotencyKey ? { headers: { 'Idempotency-Key': request.idempotencyKey } } : {}),
		});
	} catch (error) {
		throw new NodeApiError(context.getNode(), error as JsonObject, {
			itemIndex: request.itemIndex,
		});
	}
}

const MAX_WAITS = 5;
const MAX_WAIT_SECONDS = 90;

/** Seconds the API asks us to wait; null when it isn't a rate limit or the wait is too long (the daily limit). */
function secondsToWait({ statusCode, headers }: ApiAnswer): number | null {
	const seconds = Number(headers?.['retry-after'] ?? Number.NaN);
	return statusCode === 429 && seconds <= MAX_WAIT_SECONDS ? Math.max(seconds, 1) : null;
}

async function sendAndWait(
	context: ApiContext,
	request: ApiRequest,
	waits = 0,
): Promise<ApiAnswer> {
	const answer = await send(context, request);
	const seconds = secondsToWait(answer);
	if (seconds === null || !request.wait || waits >= MAX_WAITS) return answer;
	await request.wait(seconds * 1000);
	return await sendAndWait(context, request, waits + 1);
}

export async function apiRequest(context: ApiContext, request: ApiRequest): Promise<ApiEnvelope> {
	const { statusCode, body } = await sendAndWait(context, request);
	if (statusCode < 200 || statusCode > 299) {
		throw toApiError(context.getNode(), statusCode, body, request.itemIndex);
	}
	if (body === null || typeof body !== 'object' || !('data' in body)) {
		throw new NodeOperationError(
			context.getNode(),
			'The answer is not from the Fulfillbot API. Check the API Base URL in the credential.',
			{ itemIndex: request.itemIndex },
		);
	}
	return body as ApiEnvelope;
}

/** Reads a paged list until the limit (null = everything). */
export async function apiList(
	context: ApiContext,
	request: Omit<ApiRequest, 'method' | 'body' | 'idempotencyKey'>,
	limit: number | null,
): Promise<IDataObject[]> {
	const from = async (page: number, found: IDataObject[]): Promise<IDataObject[]> => {
		const { data, meta } = await apiRequest(context, {
			...request,
			method: 'GET',
			qs: { ...request.qs, page },
		});
		const all = [...found, ...(data as IDataObject[])];
		if (limit !== null && all.length >= limit) return all.slice(0, limit);
		return page >= (meta?.pageCount ?? 1) ? all : await from(page + 1, all);
	};
	return await from(1, []);
}
