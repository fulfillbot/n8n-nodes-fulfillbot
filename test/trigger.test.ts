import { createHmac } from 'node:crypto';
import type { IDataObject, IHttpRequestOptions } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';
import { FulfillbotTrigger } from '../nodes/FulfillbotTrigger/FulfillbotTrigger.node';
import { type FakeResponse, fakeContext, ok } from './fake-context';

const URL_ = 'https://n8n.example.com/webhook/abc';
const trigger = new FulfillbotTrigger();
const { checkExists, create, delete: remove } = trigger.webhookMethods.default;
const PARAMETERS = { events: ['order.status_changed'], fetchRecord: true };

const hook = (
	respond: (request: IHttpRequestOptions) => FakeResponse,
	url = URL_,
	stored: IDataObject = {},
) => {
	const fake = fakeContext(respond, PARAMETERS, {
		getNodeWebhookUrl: () => url,
		getWorkflow: () => ({ id: 'wf-1', name: 'My flow', active: true }),
	});
	Object.assign(fake.staticData, stored);
	return fake;
};
const endpoint = (changes: object = {}) => ({
	id: 'whe_1',
	url: URL_,
	events: ['order.status_changed'],
	active: true,
	...changes,
});

describe('subscription', () => {
	it('create subscribes and keeps the id and the secret', async () => {
		const fake = hook(() => ({
			statusCode: 201,
			body: { success: true, data: { ...endpoint(), signingSecret: 'whsec_1' } },
		}));
		expect(await create.call(fake.context)).toBe(true);
		expect(fake.requests[0]).toMatchObject({
			method: 'POST',
			url: 'https://api.test/v1/webhooks',
			body: { url: URL_, events: ['order.status_changed'], description: 'n8n: My flow' },
		});
		expect(fake.staticData).toEqual({ endpointId: 'whe_1', signingSecret: 'whsec_1' });
	});

	it('create explains that n8n needs a public https address, without calling us', async () => {
		const fake = hook(() => ok({}), 'http://localhost:5678/webhook/abc');
		await expect(create.call(fake.context)).rejects.toThrow('public https');
		expect(fake.requests).toEqual([]);
	});

	it('checkExists: true only when our endpoint is active with the same URL and events', async () => {
		const stored = { endpointId: 'whe_1', signingSecret: 'whsec_1' };
		const listing = (row: object) =>
			hook(
				(request) =>
					request.method === 'GET' ? ok([row], { pageCount: 1 }) : ok({ deleted: true }),
				URL_,
				stored,
			);
		expect(await checkExists.call(listing(endpoint()).context)).toBe(true);
		for (const changes of [{ active: false }, { events: ['quote.created'] }]) {
			const fake = listing(endpoint(changes));
			expect(await checkExists.call(fake.context)).toBe(false);
			expect(fake.requests[1]).toMatchObject({
				method: 'DELETE',
				url: 'https://api.test/v1/webhooks/whe_1',
			});
			expect(fake.staticData).toEqual({});
		}
	});

	it('checkExists removes a leftover endpoint for this URL whose secret we no longer have', async () => {
		const fake = hook((request) =>
			request.method === 'GET'
				? ok([endpoint(), endpoint({ id: 'whe_2', url: 'https://other.example.com' })], {
						pageCount: 1,
					})
				: ok({}),
		);
		expect(await checkExists.call(fake.context)).toBe(false);
		expect(fake.requests.filter(({ method }) => method === 'DELETE').map(({ url }) => url)).toEqual(
			['https://api.test/v1/webhooks/whe_1'],
		);
	});

	it('delete unsubscribes; an endpoint that is already gone is fine; other errors are shown', async () => {
		const stored = { endpointId: 'whe_1', signingSecret: 'whsec_1' };
		const answering = (answer: FakeResponse) =>
			hook(
				(request) => (request.method === 'GET' ? ok([endpoint()], { pageCount: 1 }) : answer),
				URL_,
				stored,
			);
		const fine = answering(ok({ deleted: true }));
		expect(await remove.call(fine.context)).toBe(true);
		expect(fine.requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
			'GET https://api.test/v1/webhooks',
			'DELETE https://api.test/v1/webhooks/whe_1',
		]);
		expect(fine.staticData).toEqual({});
		const gone = answering({
			statusCode: 404,
			body: { success: false, code: 'webhook_endpoint_not_found', error: 'Gone.' },
		});
		expect(await remove.call(gone.context)).toBe(true);
		await expect(remove.call(answering({ statusCode: 500, body: {} }).context)).rejects.toThrow(
			'HTTP 500',
		);
	});

	it('delete finds the endpoint by its URL when n8n never saved our id, and leaves others alone', async () => {
		const fake = hook((request) =>
			request.method === 'GET'
				? ok(
						[
							endpoint({ id: 'whe_7' }),
							endpoint({ id: 'whe_8', url: 'https://n8n.example.com/webhook-test/abc' }),
						],
						{ pageCount: 1 },
					)
				: ok({}),
		);
		await remove.call(fake.context);
		expect(fake.requests.filter(({ method }) => method === 'DELETE').map(({ url }) => url)).toEqual(
			['https://api.test/v1/webhooks/whe_7'],
		);
	});

	it('delete waits when the API asks to slow down', async () => {
		vi.useFakeTimers();
		try {
			const answers: FakeResponse[] = [
				{
					statusCode: 429,
					headers: { 'retry-after': '3' },
					body: { success: false, code: 'rate_limited', error: 'Slow.' },
				},
				ok({}),
			];
			const fake = hook(
				(request) =>
					request.method === 'GET'
						? ok([endpoint()], { pageCount: 1 })
						: (answers.shift() as FakeResponse),
				URL_,
				{ endpointId: 'whe_1' },
			);
			const result = remove.call(fake.context);
			await vi.advanceTimersByTimeAsync(4000);
			expect(await result).toBe(true);
			expect(fake.requests.filter(({ method }) => method === 'DELETE')).toHaveLength(2);
		} finally {
			vi.useRealTimers();
		}
	});

	it('checkExists replaces duplicates for the same URL', async () => {
		const fake = hook(
			(request) =>
				request.method === 'GET'
					? ok([endpoint(), endpoint({ id: 'whe_2' })], { pageCount: 1 })
					: ok({}),
			URL_,
			{ endpointId: 'whe_1', signingSecret: 'whsec_1' },
		);
		expect(await checkExists.call(fake.context)).toBe(false);
		expect(fake.requests.filter(({ method }) => method === 'DELETE')).toHaveLength(2);
	});
});

describe('webhook', () => {
	const EVENT = {
		id: 'evt_1',
		type: 'order.status_changed',
		createdAt: '2026-12-08T02:00:00.000Z',
		data: { id: 'o1', status: 'SHIPPED' },
	};

	function receive(
		event: object,
		options: {
			secret?: string;
			parameters?: IDataObject;
			respond?: (request: IHttpRequestOptions) => FakeResponse;
			extra?: object;
		} = {},
	) {
		const rawBody = JSON.stringify(event);
		const t = Math.floor(Date.now() / 1000);
		const signature = `t=${t},v1=${createHmac('sha256', options.secret ?? 'whsec_1')
			.update(`${t}.${rawBody}`)
			.digest('hex')}`;
		const answered: { status?: number } = {};
		const response = {
			status: (status: number) => Object.assign(response, ((answered.status = status), {})),
			json: () => response,
		};
		const fake = fakeContext(
			options.respond ?? (() => ok({ id: 'o1', number: 'DS1' })),
			options.parameters ?? PARAMETERS,
			{
				getHeaderData: () => ({ 'x-webhook-signature': signature }),
				getRequestObject: () => ({ rawBody: Buffer.from(rawBody) }),
				getResponseObject: () => response,
				...options.extra,
			},
		);
		Object.assign(fake.staticData, { endpointId: 'whe_1', signingSecret: 'whsec_1' });
		return { result: trigger.webhook.call(fake.context), answered, requests: fake.requests };
	}

	it('starts the workflow with the event and the full record', async () => {
		const { result, requests } = receive(EVENT);
		expect(await result).toEqual({
			workflowData: [
				[
					{
						json: {
							eventId: 'evt_1',
							event: 'order.status_changed',
							createdAt: EVENT.createdAt,
							recordId: 'o1',
							status: 'SHIPPED',
							record: { id: 'o1', number: 'DS1' },
						},
					},
				],
			],
		});
		expect(requests[0].url).toBe('https://api.test/v1/orders/o1');
	});

	it('can skip fetching the record', async () => {
		const { result, requests } = receive(EVENT, {
			parameters: { ...PARAMETERS, fetchRecord: false },
		});
		expect((await result).workflowData?.[0][0].json).not.toHaveProperty('record');
		expect(requests).toEqual([]);
	});

	it('a top-up has no page of its own: it is found in the list', async () => {
		const { result } = receive(
			{ ...EVENT, type: 'wallet.top_up_approved', data: { id: 't2', status: 'APPROVED' } },
			{ respond: () => ok([{ id: 't1' }, { id: 't2', creditedCents: 5000 }], { pageCount: 1 }) },
		);
		expect((await result).workflowData?.[0][0].json.record).toEqual({
			id: 't2',
			creditedCents: 5000,
		});
	});

	it('answers 401 and starts nothing when the signature is wrong', async () => {
		const { result, answered, requests } = receive(EVENT, { secret: 'whsec_wrong' });
		expect(await result).toEqual({ noWebhookResponse: true });
		expect(answered.status).toBe(401);
		expect(requests).toEqual([]);
	});

	it('accepts a test event from the portal without starting the workflow', async () => {
		expect(await receive({ ...EVENT, type: 'webhook.test' }).result).toEqual({
			webhookResponse: 'OK',
		});
	});

	it.each([401, 403, 404])(
		'HTTP %i for the record: starts the workflow without it and says why',
		async (statusCode) => {
			const { result } = receive(EVENT, {
				respond: () => ({ statusCode, body: { success: false, code: 'x', error: 'No access.' } }),
			});
			expect((await result).workflowData?.[0][0].json).toMatchObject({
				recordId: 'o1',
				record: null,
				recordError: 'No access.',
			});
		},
	);

	it("listening in the editor: the portal's test event starts the workflow", async () => {
		const { result } = receive(
			{ ...EVENT, type: 'webhook.test' },
			{ extra: { getMode: () => 'manual' } },
		);
		expect((await result).workflowData?.[0][0].json).toMatchObject({
			event: 'webhook.test',
			record: null,
		});
	});

	it('fails on a temporary error, so Fulfillbot sends the event again', async () => {
		await expect(
			receive(EVENT, { respond: () => ({ statusCode: 500, body: {} }) }).result,
		).rejects.toThrow('HTTP 500');
	});
});
