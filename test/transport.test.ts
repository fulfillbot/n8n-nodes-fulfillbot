import { NodeApiError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { apiList, apiRequest } from '../nodes/shared/transport';
import { fakeContext, ok } from './fake-context';

const failure = async (statusCode: number, body: object): Promise<NodeApiError> => {
	const { context } = fakeContext(() => ({ statusCode, body }));
	return await apiRequest(context, { method: 'GET', path: '/orders' }).then(
		() => {
			throw new Error('expected a failure');
		},
		(error) => error as NodeApiError,
	);
};

describe('apiRequest', () => {
	it('joins the base URL without a double slash and sends body, query and Idempotency-Key', async () => {
		const { context, requests } = fakeContext(() => ok({ id: 'o1' }));
		await apiRequest(context, {
			method: 'POST',
			path: '/orders',
			qs: { a: 1 },
			body: { x: 1 },
			idempotencyKey: 'k',
		});
		expect(requests[0]).toMatchObject({
			url: 'https://api.test/v1/orders',
			method: 'POST',
			qs: { a: 1 },
			body: { x: 1 },
			headers: { 'Idempotency-Key': 'k' },
		});
	});

	it('shows our message, the field problems and the HTTP code', async () => {
		const error = await failure(422, {
			success: false,
			code: 'validation_failed',
			error: 'Check the highlighted fields.',
			details: [{ path: 'lines.0.qty', message: 'Enter a quantity.' }],
		});
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('Check the highlighted fields.');
		expect(error.description).toContain('lines.0.qty: Enter a quantity.');
		expect(error.httpCode).toBe('422');
	});

	it.each([
		['insufficient_scope', 403, 'Full access'],
		['invalid_api_key', 401, 'Settings > API access'],
		['rate_limited', 429, 'fewer items'],
	])('%s tells the user what to do', async (code, status, hint) => {
		expect((await failure(status, { success: false, code, error: 'Nope.' })).description).toContain(
			hint,
		);
	});

	it('copes with an answer that is not ours, such as a proxy error page', async () => {
		const error = await failure(502, '<html>Bad gateway</html>' as never);
		expect(error.message).toContain('HTTP 502');
	});
});

describe('apiList', () => {
	const page = (request: { qs?: { page?: unknown } }) =>
		ok([{ id: `${String(request.qs?.page)}a` }, { id: `${String(request.qs?.page)}b` }], {
			pageCount: 3,
		});

	it('reads every page', async () => {
		const { context, requests } = fakeContext(page as never);
		expect(await apiList(context, { path: '/orders' }, null)).toHaveLength(6);
		expect(requests).toHaveLength(3);
	});

	it('stops as soon as the limit is reached', async () => {
		const { context, requests } = fakeContext(page as never);
		expect(await apiList(context, { path: '/orders' }, 3)).toEqual([
			{ id: '1a' },
			{ id: '1b' },
			{ id: '2a' },
		]);
		expect(requests).toHaveLength(2);
	});
});
