import type { IDataObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { OPERATIONS } from '../nodes/Fulfillbot/operations';
import { runOperation } from '../nodes/Fulfillbot/run-operation';
import { fakeContext, ok } from './fake-context';

async function run(parameters: IDataObject, extra: object = {}) {
	const fake = fakeContext(
		(request) =>
			request.method === 'GET' &&
			!/\/(me|wallet)$/.test(request.url) &&
			!/[^/]*1$/.test(request.url)
				? ok([{ id: 'x' }], { pageCount: 1 })
				: ok({ id: 'x' }),
		parameters,
		extra,
	);
	const output = await runOperation(fake.context, 0);
	return { output, request: fake.requests[0], requests: fake.requests };
}

const ORDER = {
	resource: 'order',
	countryCode: 'us',
	recipientName: 'Ann Lee',
	address1: '1 Main St',
	city: 'Austin',
	itemsInput: 'fields',
	items: { item: [{ customerSku: 'TEE-M', productId: '', title: '', qty: 2 }] },
	additionalFields: {
		buyerNote: 'Leave at door',
		province: 'TX',
		postalCode: '78701',
		storeOrderNo: '#1001',
	},
};

describe('operation table', () => {
	it('covers the 28 API operations', () => {
		const all = Object.values(OPERATIONS).flatMap((operations) =>
			Object.values(operations).map((spec) => `${spec.method} ${spec.path}`),
		);
		expect(all.sort()).toEqual(
			[
				'GET /me',
				'GET /wallet',
				'GET /wallet/ledger',
				'GET /wallet/top-ups',
				'GET /products',
				'GET /products/{id}',
				'POST /sku-mappings',
				'GET /inventory',
				'GET /orders',
				'GET /orders/{id}',
				'POST /orders/preview',
				'POST /orders',
				'PATCH /orders/{id}',
				'POST /orders/{id}/cancel',
				'GET /purchase-orders',
				'GET /purchase-orders/{id}',
				'GET /shipments',
				'GET /shipments/{id}',
				'POST /shipments/estimate',
				'POST /shipments',
				'POST /shipments/{id}/cancel',
				'POST /shipments/{id}/confirm',
				'GET /requests',
				'GET /requests/{id}',
				'POST /requests/sourcing',
				'POST /requests/reorder',
				'GET /quotes',
				'GET /quotes/{id}',
			].sort(),
		);
	});

	it('order: create sends the address, the lines and an Idempotency-Key', async () => {
		const { request, output } = await run({
			...ORDER,
			operation: 'create',
			chargesConfirmed: true,
		});
		expect(request).toMatchObject({ method: 'POST', url: 'https://api.test/v1/orders' });
		expect(request.body).toEqual({
			countryCode: 'US',
			recipientName: 'Ann Lee',
			address1: '1 Main St',
			city: 'Austin',
			province: 'TX',
			postalCode: '78701',
			storeOrderNo: '#1001',
			buyerNote: 'Leave at door',
			lines: [{ customerSku: 'TEE-M', qty: 2 }],
		});
		expect(request.headers).toEqual({
			'Idempotency-Key': expect.stringMatching(/^n8n-[0-9a-f]{64}$/),
		});
		expect(output).toEqual([{ id: 'x' }]);
	});

	it.each([
		['order', 'create'],
		['order', 'update'],
		['skuMapping', 'create'],
	])('%s: %s refuses to run until the charges are confirmed', async (resource, operation) => {
		const fake = fakeContext(() => ok({}), {
			...ORDER,
			resource,
			operation,
			orderId: 'o1',
			customerSku: 'A',
			productId: 'p1',
			chargesConfirmed: false,
		});
		await expect(runOperation(fake.context, 0)).rejects.toThrow('can use your wallet balance');
		expect(fake.requests).toEqual([]);
	});

	it('order: preview needs no confirmation', async () => {
		expect((await run({ ...ORDER, operation: 'preview' })).request.url).toBe(
			'https://api.test/v1/orders/preview',
		);
	});

	it('the same attempt has the same Idempotency-Key; another item, loop run or execution has another', async () => {
		const keyOf = async (itemIndex: number, extra: object) => {
			const fake = fakeContext(
				() => ok({}),
				{ ...ORDER, operation: 'create', chargesConfirmed: true },
				extra,
			);
			await runOperation(fake.context, itemIndex);
			return (fake.requests[0].headers as IDataObject)['Idempotency-Key'];
		};
		const base = await keyOf(0, {});
		expect(await keyOf(0, {})).toBe(base);
		expect(await keyOf(1, {})).not.toBe(base);
		expect(await keyOf(0, { getWorkflowDataProxy: () => ({ $runIndex: 1 }) })).not.toBe(base);
		expect(await keyOf(0, { getExecutionId: () => 'exec-2' })).not.toBe(base);
	});

	it('lines as JSON: text or an array from an expression; anything else is explained', async () => {
		const create = (itemsJson: unknown) =>
			run({
				...ORDER,
				operation: 'create',
				chargesConfirmed: true,
				itemsInput: 'json',
				itemsJson,
			} as IDataObject);
		expect((await create('[{"customerSku":"A","qty":1}]')).request.body).toMatchObject({
			lines: [{ customerSku: 'A', qty: 1 }],
		});
		expect((await create([{ productId: 'p1', qty: 3 }])).request.body).toMatchObject({
			lines: [{ productId: 'p1', qty: 3 }],
		});
		await expect(create('{"qty":1}')).rejects.toThrow('must be a JSON array');
		await expect(create('[oops')).rejects.toThrow('must be a JSON array');
	});

	it('an empty item list is explained before anything is sent', async () => {
		await expect(
			run({ ...ORDER, operation: 'create', chargesConfirmed: true, items: {} }),
		).rejects.toThrow('Add at least one item');
	});

	it('order: get many sends the filters; a date without a time zone is in the workflow time zone', async () => {
		const { request } = await run({
			resource: 'order',
			operation: 'getAll',
			returnAll: true,
			filters: { status: 'SHIPPED', updatedSince: '2026-12-01T08:00:00' },
		});
		expect(request.qs).toEqual({
			status: 'SHIPPED',
			updatedSince: '2026-12-01T08:00:00.000Z',
			page: 1,
		});
		const zoned = await run({
			resource: 'order',
			operation: 'getAll',
			returnAll: true,
			filters: { updatedSince: '2026-12-01T08:00:00+08:00' },
		});
		expect(zoned.request.qs).toEqual({ updatedSince: '2026-12-01T00:00:00.000Z', page: 1 });
		await expect(
			run({
				resource: 'order',
				operation: 'getAll',
				returnAll: true,
				filters: { updatedSince: 'yesterday' },
			}),
		).rejects.toThrow('Updated Since');
	});

	it('ids go into the path, encoded; a missing id is explained', async () => {
		expect(
			(await run({ resource: 'shipment', operation: 'confirm', shipmentId: 's/1', version: 'v9' }))
				.request,
		).toMatchObject({
			url: 'https://api.test/v1/shipments/s%2F1/confirm',
			body: { version: 'v9' },
		});
		await expect(run({ resource: 'order', operation: 'get', orderId: '' })).rejects.toThrow('ID');
	});

	it('request: sourcing turns dollars into cents and the date into YYYY-MM-DD', async () => {
		const { request } = await run({
			resource: 'request',
			operation: 'createSourcing',
			countryCode: 'de',
			purpose: 'SHIP_TO_ME',
			itemsInput: 'fields',
			items: {
				item: [
					{
						productUrl: 'https://www.example.com/p',
						title: 'Mug',
						qty: 100,
						targetPriceUsd: 2.35,
						specs: '',
					},
				],
			},
			additionalFields: { neededBy: '2027-01-15T00:00:00', note: 'Gift box' },
		});
		expect(request.body).toEqual({
			countryCode: 'DE',
			purpose: 'SHIP_TO_ME',
			neededBy: '2027-01-15',
			note: 'Gift box',
			items: [
				{ productUrl: 'https://www.example.com/p', title: 'Mug', qty: 100, targetPriceCents: 235 },
			],
		});
	});

	it('request: reorder, shipment: create and estimate, SKU mapping', async () => {
		const items = { itemsInput: 'fields', items: { item: [{ productId: 'p1', qty: 5 }] } };
		expect(
			(
				await run({
					resource: 'request',
					operation: 'createReorder',
					purpose: 'DROPSHIP_STOCK',
					...items,
					additionalFields: {},
				})
			).request.body,
		).toEqual({ purpose: 'DROPSHIP_STOCK', items: [{ productId: 'p1', qty: 5 }] });
		expect(
			(
				await run({
					resource: 'shipment',
					operation: 'create',
					kind: 'FBA',
					countryCode: 'us',
					...items,
					additionalFields: { fbaWarehouseCode: 'ONT8' },
				})
			).request.body,
		).toEqual({
			kind: 'FBA',
			countryCode: 'US',
			transportMode: 'AIR',
			fbaWarehouseCode: 'ONT8',
			lines: [{ productId: 'p1', qty: 5 }],
		});
		expect(
			(
				await run({
					resource: 'shipment',
					operation: 'estimate',
					countryCode: 'us',
					...items,
					additionalFields: { postalCode: '90001' },
				})
			).request.body,
		).toEqual({ countryCode: 'US', postalCode: '90001', lines: [{ productId: 'p1', qty: 5 }] });
		expect(
			(
				await run({
					resource: 'skuMapping',
					operation: 'create',
					customerSku: 'A',
					productId: 'p1',
					options: { move: true },
					chargesConfirmed: true,
				})
			).request.body,
		).toEqual({ customerSku: 'A', productId: 'p1', move: true });
		expect(
			(
				await run({
					resource: 'skuMapping',
					operation: 'create',
					customerSku: 'A',
					productId: 'p1',
					chargesConfirmed: true,
				})
			).request.body,
		).toEqual({ customerSku: 'A', productId: 'p1', move: false });
	});

	it('order: cancel sends the reason from Additional Fields', async () => {
		const cancel = { resource: 'order', operation: 'cancel', orderId: 'o1' };
		expect(
			(await run({ ...cancel, additionalFields: { reason: 'Customer changed mind' } })).request
				.body,
		).toEqual({ reason: 'Customer changed mind' });
		expect((await run(cancel)).request.body).toEqual({});
	});

	it('wallet lists use the limit', async () => {
		expect(
			(await run({ resource: 'wallet', operation: 'getTopUps', returnAll: false, limit: 1 }))
				.request.url,
		).toBe('https://api.test/v1/wallet/top-ups');
	});
});
