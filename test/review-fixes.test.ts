import type { IDataObject, IHttpRequestOptions } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';
import { Fulfillbot } from '../nodes/Fulfillbot/Fulfillbot.node';
import { runOperation } from '../nodes/Fulfillbot/run-operation';
import { fakeContext, ok } from './fake-context';

const ADDRESS = {
	countryCode: 'us',
	recipientName: 'Ann Lee',
	address1: '1 Main St',
	city: 'Austin',
};
const CREATE = {
	...ADDRESS,
	resource: 'order',
	operation: 'create',
	chargesConfirmed: true,
	itemsInput: 'fields',
	items: { item: [{ customerSku: 'TEE-M', qty: 1 }] },
};
const keyOf = (request: IHttpRequestOptions) =>
	(request.headers as IDataObject)['Idempotency-Key'] as string;

describe('automatic Idempotency-Key when an AI calls the node as a tool', () => {
	const call = async (args: object, extra: object) => {
		const fake = fakeContext(() => ok({}), CREATE, {
			isToolExecution: () => true,
			getInputData: () => [{ json: args }],
			...extra,
		});
		await runOperation(fake.context, 0);
		return keyOf(fake.requests[0]);
	};

	it('every try of one tool call has the same key, although n8n raises the run index', async () => {
		const args = { sku: 'A' };
		const first = await call(args, { getWorkflowDataProxy: () => ({ $runIndex: 0 }) });
		expect(await call(args, { getWorkflowDataProxy: () => ({ $runIndex: 1 }) })).toBe(first);
	});

	it('two tool calls never share a key, even with equal input and no execution id', async () => {
		const none = { getExecutionId: () => undefined };
		expect(await call({ sku: 'A' }, none)).not.toBe(await call({ sku: 'A' }, none));
	});

	it('outside a tool, a missing execution id does not make different calls look like retries', async () => {
		const none = { isToolExecution: () => false, getExecutionId: () => undefined };
		expect(await call({ sku: 'A' }, none)).not.toBe(await call({ sku: 'B' }, none));
	});
});

describe('charge confirmation', () => {
	it('is read unresolved, so an expression or $fromAI() can never confirm it', async () => {
		const asked: unknown[] = [];
		const fake = fakeContext(() => ok({}), CREATE);
		const original = (fake.context as { getNodeParameter: (...args: unknown[]) => unknown })
			.getNodeParameter;
		const context = {
			...(fake.context as object),
			getNodeParameter: (
				name: string,
				index: unknown,
				fallback: unknown,
				options?: { rawExpressions?: boolean },
			) => {
				if (name !== 'chargesConfirmed') return original(name, index, fallback);
				asked.push(options);
				return options?.rawExpressions ? "={{ $fromAI('confirm', '', 'boolean') }}" : true;
			},
		} as never;
		await expect(runOperation(context, 0)).rejects.toThrow('can use your wallet balance');
		expect(asked).toEqual([{ rawExpressions: true }]);
		expect(fake.requests).toEqual([]);
	});
});

describe('rate limit', () => {
	it('waits as long as the API asks and sends the same request again with the same key', async () => {
		vi.useFakeTimers();
		try {
			let calls = 0;
			const fake = fakeContext(() => {
				calls += 1;
				return calls === 1
					? {
							statusCode: 429,
							headers: { 'retry-after': '12' },
							body: { success: false, code: 'rate_limited', error: 'Slow down.' },
						}
					: ok({ id: 'o1' });
			}, CREATE);
			const result = runOperation(fake.context, 0);
			await vi.advanceTimersByTimeAsync(11_000);
			expect(fake.requests).toHaveLength(1);
			await vi.advanceTimersByTimeAsync(3_000);
			expect(await result).toEqual([{ id: 'o1' }]);
			expect(keyOf(fake.requests[1])).toBe(keyOf(fake.requests[0]));
		} finally {
			vi.useRealTimers();
		}
	});

	it('does not wait for the daily limit', async () => {
		const fake = fakeContext(
			() => ({
				statusCode: 429,
				headers: { 'retry-after': '40000' },
				body: { success: false, code: 'rate_limited', error: 'Slow down.' },
			}),
			CREATE,
		);
		await expect(runOperation(fake.context, 0)).rejects.toThrow('Slow down.');
		expect(fake.requests).toHaveLength(1);
	});
});

describe('values from earlier nodes', () => {
	const bodyOf = async (parameters: IDataObject) => {
		const fake = fakeContext(() => ok({}), parameters);
		await runOperation(fake.context, 0);
		return fake.requests[0].body as IDataObject;
	};

	it('numbers become text, text quantities become numbers, null counts as empty', async () => {
		const body = await bodyOf({
			...CREATE,
			items: { item: [{ customerSku: 12345, qty: '2', title: null }] },
			additionalFields: {
				postalCode: 78701,
				storeOrderNo: 1001,
				province: null,
				recipientPhone: 15125550100,
			},
		});
		expect(body).toMatchObject({
			postalCode: '78701',
			storeOrderNo: '1001',
			recipientPhone: '15125550100',
			lines: [{ customerSku: '12345', qty: 2 }],
		});
		expect(body).not.toHaveProperty('province');
	});

	it('the same goes for items given as JSON', async () => {
		expect(
			(await bodyOf({ ...CREATE, itemsInput: 'json', itemsJson: [{ customerSku: 777, qty: '3' }] }))
				.lines,
		).toEqual([{ customerSku: '777', qty: 3 }]);
	});

	it.each(['', 'two', 0, 1.5, null])('quantity %j is explained', async (qty) => {
		await expect(
			bodyOf({ ...CREATE, items: { item: [{ customerSku: 'A', qty }] } }),
		).rejects.toThrow('Quantity');
	});

	it('a price that is not a number is explained instead of dropped', async () => {
		const sourcing = (targetPriceUsd: unknown) =>
			bodyOf({
				resource: 'request',
				operation: 'createSourcing',
				countryCode: 'US',
				purpose: 'SHIP_TO_ME',
				itemsInput: 'fields',
				items: {
					item: [{ productUrl: 'https://www.example.com', title: 'Mug', qty: 1, targetPriceUsd }],
				},
			} as IDataObject);
		await expect(sourcing('$2.35')).rejects.toThrow('Target Price');
		expect((await sourcing('2.35')).items).toEqual([
			{ productUrl: 'https://www.example.com', title: 'Mug', qty: 1, targetPriceCents: 235 },
		]);
		expect((await sourcing('')).items).toEqual([
			{ productUrl: 'https://www.example.com', title: 'Mug', qty: 1 },
		]);
	});

	it('a missing country is not turned into text', async () => {
		expect(await bodyOf({ ...CREATE, countryCode: null })).not.toHaveProperty('countryCode');
	});
});

describe('order: update', () => {
	const CURRENT = {
		id: 'o1',
		storeOrderNo: '#1001',
		buyerNote: 'Ring twice',
		recipient: {
			name: 'Ann Lee',
			company: 'ACME',
			phone: '+1 512',
			email: 'ann@example.com',
			address1: '1 Main St',
			address2: 'Apt 2',
			city: 'Austin',
			province: 'TX',
			postalCode: '00000',
			country: 'United States',
			countryCode: 'US',
		},
		lines: [
			{
				productId: 'p1',
				productSku: 'X',
				productName: 'Mug',
				customerSku: 'MUG',
				title: 'Mug',
				qty: 2,
			},
			{
				productId: null,
				productSku: null,
				productName: null,
				customerSku: 'JAR',
				title: '',
				qty: 1,
			},
		],
	};
	const update = async (parameters: IDataObject) => {
		const fake = fakeContext(() => ok(CURRENT), {
			resource: 'order',
			operation: 'update',
			orderId: 'o1',
			chargesConfirmed: true,
			itemsInput: 'fields',
			items: {},
			updateFields: {},
			...parameters,
		});
		await runOperation(fake.context, 0);
		return fake.requests;
	};

	it('reads the order first and keeps everything you did not change', async () => {
		const [read, write] = await update({ updateFields: { postalCode: 78701 } });
		expect(read).toMatchObject({ method: 'GET', url: 'https://api.test/v1/orders/o1' });
		expect(write).toMatchObject({ method: 'PATCH', url: 'https://api.test/v1/orders/o1' });
		expect(write.body).toEqual({
			storeOrderNo: '#1001',
			buyerNote: 'Ring twice',
			recipientName: 'Ann Lee',
			recipientCompany: 'ACME',
			recipientPhone: '+1 512',
			recipientEmail: 'ann@example.com',
			address1: '1 Main St',
			address2: 'Apt 2',
			city: 'Austin',
			province: 'TX',
			postalCode: '78701',
			countryCode: 'US',
			lines: [
				{ productId: 'p1', customerSku: 'MUG', title: 'Mug', qty: 2 },
				{ customerSku: 'JAR', qty: 1 },
			],
		});
	});

	it('a field you add and leave empty is cleared; new items replace the old ones', async () => {
		const [, write] = await update({
			updateFields: { address2: '', countryCode: 'ca' },
			items: { item: [{ productId: 'p9', qty: 4 }] },
		});
		expect(write.body).toMatchObject({
			address2: '',
			countryCode: 'CA',
			lines: [{ productId: 'p9', qty: 4 }],
		});
	});
});

describe('shipment: create', () => {
	it('sends the address fields for an address and the warehouse code for FBA', async () => {
		const run = async (parameters: IDataObject) => {
			const fake = fakeContext(() => ok({}), {
				resource: 'shipment',
				operation: 'create',
				countryCode: 'US',
				additionalFields: { transportMode: 'SEA' },
				itemsInput: 'fields',
				items: { item: [{ productId: 'p1', qty: 5 }] },
				...parameters,
			});
			await runOperation(fake.context, 0);
			return fake.requests[0].body;
		};
		expect(
			await run({
				kind: 'WHOLESALE',
				recipientName: 'Ann',
				address1: '1 Main St',
				city: 'Austin',
				additionalFields: { transportMode: 'SEA', province: 'TX', postalCode: 78701 },
			}),
		).toEqual({
			kind: 'WHOLESALE',
			countryCode: 'US',
			transportMode: 'SEA',
			recipientName: 'Ann',
			address1: '1 Main St',
			city: 'Austin',
			province: 'TX',
			postalCode: '78701',
			lines: [{ productId: 'p1', qty: 5 }],
		});
		// An address you filled in before you switched to FBA is not sent
		expect(
			await run({
				kind: 'FBA',
				fbaWarehouseCode: 'ONT8',
				additionalFields: { transportMode: 'SEA', province: 'TX', postalCode: '78701' },
			}),
		).toEqual({
			kind: 'FBA',
			countryCode: 'US',
			transportMode: 'SEA',
			fbaWarehouseCode: 'ONT8',
			lines: [{ productId: 'p1', qty: 5 }],
		});
		// The API needs a transport mode, so one that isn't chosen is air
		for (const additionalFields of [{}, { transportMode: '' }, { transportMode: undefined }]) {
			expect(await run({ kind: 'FBA', fbaWarehouseCode: 'ONT8', additionalFields })).toMatchObject({
				transportMode: 'AIR',
			});
		}
	});
});

describe('your own Idempotency Key', () => {
	it('any text works, and the same text in another operation is another key', async () => {
		const key = async (parameters: IDataObject) => {
			const fake = fakeContext(() => ok({}), {
				...parameters,
				options: { idempotencyKey: 'Order 1001' },
			});
			await runOperation(fake.context, 0);
			return keyOf(fake.requests[0]);
		};
		const order = await key(CREATE);
		expect(order).toMatch(/^n8n-[0-9a-f]{64}$/);
		expect(await key(CREATE)).toBe(order);
		expect(
			await key({
				resource: 'request',
				operation: 'createReorder',
				purpose: 'SHIP_TO_ME',
				itemsInput: 'fields',
				items: { item: [{ productId: 'p', qty: 1 }] },
			}),
		).not.toBe(order);
	});
});

describe('dates', () => {
	it('a filter without a time zone is read in the workflow time zone', async () => {
		const since = async (zone: string, updatedSince: string) => {
			const fake = fakeContext(
				() => ok([], { pageCount: 1 }),
				{ resource: 'order', operation: 'getAll', returnAll: true, filters: { updatedSince } },
				{ getTimezone: () => zone },
			);
			await runOperation(fake.context, 0);
			return (fake.requests[0].qs as IDataObject).updatedSince;
		};
		expect(await since('Asia/Shanghai', '2026-12-01T08:00:00')).toBe('2026-12-01T00:00:00.000Z');
		expect(await since('America/New_York', '2026-07-01T00:00:00')).toBe('2026-07-01T04:00:00.000Z');
		expect(await since('America/New_York', '2026-12-01')).toBe('2026-12-01T05:00:00.000Z');
		expect(await since('Asia/Shanghai', '2026-12-01T08:00:00Z')).toBe('2026-12-01T08:00:00.000Z');
	});
});

describe('answers that are not ours', () => {
	it('a 200 without data points at the base URL', async () => {
		const fake = fakeContext(() => ({ statusCode: 200, body: '<html></html>' }), {
			resource: 'account',
			operation: 'get',
		});
		await expect(runOperation(fake.context, 0)).rejects.toThrow('API Base URL');
	});
});

describe('node', () => {
	it('with Continue On Fail the error item carries the code and the details', async () => {
		const fake = fakeContext(
			() => ({
				statusCode: 422,
				body: { success: false, code: 'stock_short', error: 'Not enough stock.' },
			}),
			{ resource: 'account', operation: 'get' },
			{ continueOnFail: () => true },
		);
		const [[item]] = await new Fulfillbot().execute.call(fake.context);
		// The only key, and no `error` on the item: see errorDetails
		expect(item).toEqual({
			json: {
				error: {
					message: 'Not enough stock.',
					code: 'stock_short',
					description: 'Error code: stock_short',
				},
			},
			pairedItem: { item: 0 },
		});
	});

	it('the order picker shows your order number, and only orders that can be changed for Update and Cancel', async () => {
		const pick = async (operation: string) => {
			const fake = fakeContext(
				() =>
					ok([{ id: 'o1', number: 'DS1', storeOrderNo: '#1001', recipientName: 'Ann' }], {
						pageCount: 1,
					}),
				{},
				{ getCurrentNodeParameter: () => operation },
			);
			const result = await new Fulfillbot().methods.listSearch.searchOrders.call(fake.context);
			return { result, qs: fake.requests[0].qs };
		};
		expect(await pick('get')).toEqual({
			result: { results: [{ name: 'DS1 · #1001 · Ann', value: 'o1' }], paginationToken: undefined },
			qs: { page: 1 },
		});
		expect((await pick('update')).qs).toEqual({ page: 1, status: 'NEEDS_ATTENTION' });
	});
});

describe('second review', () => {
	it('an AI tool call does not wait for the rate limit: the caller would give up and ask again', async () => {
		const limited = {
			statusCode: 429,
			headers: { 'retry-after': '30' },
			body: { success: false, code: 'rate_limited', error: 'Slow down.' },
		};
		const fake = fakeContext(() => limited, CREATE, { isToolExecution: () => true });
		await expect(runOperation(fake.context, 0)).rejects.toThrow('Slow down.');
		expect(fake.requests).toHaveLength(1);
	});

	const bodyOf = async (parameters: IDataObject) => {
		const fake = fakeContext(
			() => ok({ recipient: {}, lines: [{ customerSku: 'OLD', qty: 1 }] }),
			parameters,
		);
		await runOperation(fake.context, 0);
		return fake.requests[fake.requests.length - 1].body as IDataObject;
	};
	const UPDATE = {
		resource: 'order',
		operation: 'update',
		orderId: 'o1',
		chargesConfirmed: true,
		updateFields: {},
	};

	it('a cleared JSON field keeps the items of an order', async () => {
		expect((await bodyOf({ ...UPDATE, itemsInput: 'json', itemsJson: '' })).lines).toEqual([
			{ customerSku: 'OLD', qty: 1 },
		]);
	});

	it('an update field whose expression finds nothing is not cleared', async () => {
		expect(
			await bodyOf({ ...UPDATE, updateFields: { city: undefined, address2: null } }),
		).toMatchObject({ address2: '' });
		expect(
			Object.keys((await bodyOf({ ...UPDATE, updateFields: { recipientName: undefined } })) ?? {}),
		).toContain('recipientName');
		const fake = fakeContext(
			() => ok({ recipient: { city: 'Austin' }, lines: [{ customerSku: 'OLD', qty: 1 }] }),
			{ ...UPDATE, updateFields: { city: undefined } },
		);
		await runOperation(fake.context, 0);
		expect(fake.requests[1].body).toMatchObject({ city: 'Austin' });
	});

	const sourcing = (item: unknown) =>
		bodyOf({
			resource: 'request',
			operation: 'createSourcing',
			countryCode: 'US',
			purpose: 'SHIP_TO_ME',
			itemsInput: 'json',
			itemsJson: [item],
		} as IDataObject);

	it('JSON items: a price in cents as text works, nonsense is explained', async () => {
		expect((await sourcing({ title: 'Mug', qty: 1, targetPriceCents: '235' })).items).toEqual([
			{ title: 'Mug', qty: 1, targetPriceCents: 235 },
		]);
		await expect(sourcing({ title: 'Mug', qty: 1, targetPriceCents: '2.35' })).rejects.toThrow(
			'targetPriceCents',
		);
		await expect(sourcing(null)).rejects.toThrow('Every item');
		await expect(sourcing('Mug')).rejects.toThrow('Every item');
	});
});
