import type { INodeProperties } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { Fulfillbot } from '../nodes/Fulfillbot/Fulfillbot.node';
import { OPERATIONS } from '../nodes/Fulfillbot/operations';
import { fakeContext, ok } from './fake-context';

const node = new Fulfillbot();
const { properties } = node.description;

const shownFor = (property: INodeProperties, resource: string, operation: string) => {
	const show = property.displayOptions?.show ?? {};
	return (
		(!show.resource || show.resource.includes(resource)) &&
		(!show.operation || show.operation.includes(operation))
	);
};
const names = (resource: string, operation: string) =>
	properties.filter((property) => shownFor(property, resource, operation)).map(({ name }) => name);

describe('Fulfillbot node', () => {
	it('offers exactly the operations in the table', () => {
		const resources = properties
			.find(({ name }) => name === 'resource')
			?.options?.map((option) => (option as { value: string }).value);
		expect([...(resources ?? [])].sort()).toEqual(Object.keys(OPERATIONS).sort());
		for (const [resource, operations] of Object.entries(OPERATIONS)) {
			const field = properties.find(
				(property) =>
					property.name === 'operation' &&
					property.displayOptions?.show?.resource?.includes(resource),
			);
			expect(
				field?.options?.map((option) => (option as { value: string }).value).sort(),
				resource,
			).toEqual(Object.keys(operations).sort());
		}
	});

	it('shows the fields each operation needs', () => {
		for (const [resource, operations] of Object.entries(OPERATIONS)) {
			for (const [operation, spec] of Object.entries(operations)) {
				const shown = names(resource, operation);
				const label = `${resource} ${operation}`;
				if (spec.idParameter) expect(shown, label).toContain(spec.idParameter);
				expect(shown.includes('returnAll'), label).toBe(spec.list === true);
				expect(shown.includes('chargesConfirmed'), label).toBe(spec.charges === true);
				expect(shown.includes('options'), label).toBe(spec.idempotent === true);
			}
		}
	});

	it('the charge confirmation starts off and is not offered as an expression', () => {
		for (const property of properties.filter(({ name }) => name === 'chargesConfirmed')) {
			expect(property).toMatchObject({ type: 'boolean', default: false, noDataExpression: true });
		}
	});

	it('Ship To is a fixed choice, because it decides which fields are required', () => {
		expect(properties.find(({ name }) => name === 'kind')).toMatchObject({
			noDataExpression: true,
		});
	});

	it('returns one linked item per record', async () => {
		const { context } = fakeContext(() => ok([{ id: 'a' }, { id: 'b' }], { pageCount: 1 }), {
			resource: 'quote',
			operation: 'getAll',
			returnAll: true,
		});
		expect(await node.execute.call(context)).toEqual([
			[
				{ json: { id: 'a' }, pairedItem: { item: 0 } },
				{ json: { id: 'b' }, pairedItem: { item: 0 } },
			],
		]);
	});

	it('wraps setting mistakes and API errors for n8n', async () => {
		const setting = fakeContext(() => ok({}), { resource: 'order', operation: 'get', orderId: '' });
		await expect(node.execute.call(setting.context)).rejects.toBeInstanceOf(NodeOperationError);
		const api = fakeContext(
			() => ({ statusCode: 404, body: { success: false, code: 'not_found', error: 'Not found.' } }),
			{ resource: 'order', operation: 'get', orderId: 'o1' },
		);
		await expect(node.execute.call(api.context)).rejects.toBeInstanceOf(NodeApiError);
	});

	it('with Continue On Fail the error becomes an item', async () => {
		const { context } = fakeContext(
			() => ok({}),
			{ resource: 'order', operation: 'get', orderId: '' },
			{ continueOnFail: () => true },
		);
		expect(await node.execute.call(context)).toEqual([
			[
				{
					json: { error: { message: 'Choose a record or enter its ID' } },
					pairedItem: { item: 0 },
				},
			],
		]);
	});

	it('pickers read one page at a time', async () => {
		const { context, requests } = fakeContext(() =>
			ok([{ id: 'o1', number: 'DS1', recipientName: 'Ann' }], { pageCount: 2 }),
		);
		expect(await node.methods.listSearch.searchOrders.call(context)).toEqual({
			results: [{ name: 'DS1 · Ann', value: 'o1' }],
			paginationToken: '2',
		});
		expect(await node.methods.listSearch.searchOrders.call(context, undefined, '2')).toEqual({
			results: [{ name: 'DS1 · Ann', value: 'o1' }],
			paginationToken: undefined,
		});
		expect(requests.map(({ qs }) => qs)).toEqual([{ page: 1 }, { page: 2 }]);
	});
});
