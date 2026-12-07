import type { INodeProperties } from 'n8n-workflow';

export const show = (resource: string, operation: string[]) => ({
	show: { resource: [resource], operation },
});

export function operationField(
	resource: string,
	options: Array<{ name: string; value: string; action: string; description: string }>,
	defaultValue: string,
): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options,
		default: defaultValue,
	};
}

export function idField(
	resource: string,
	operation: string[],
	label: string,
	name: string,
	searchListMethod: string,
): INodeProperties {
	return {
		displayName: label,
		name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions: show(resource, operation),
		modes: [
			{ displayName: 'From List', name: 'list', type: 'list', typeOptions: { searchListMethod } },
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. cm3p4r0d0001xyz7k2m9q8w1',
			},
		],
	};
}

export function listFields(resource: string, operation: string[]): INodeProperties[] {
	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			displayOptions: show(resource, operation),
			description: 'Whether to return all results or only up to a given limit',
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 50,
			displayOptions: { show: { resource: [resource], operation, returnAll: [false] } },
			description: 'Max number of results to return',
		},
	];
}

/** Lines as form rows, or as JSON for lists that come from an earlier node. */
export function itemFields(
	resource: string,
	operation: string[],
	values: INodeProperties[],
	{ jsonExample, optional = false }: { jsonExample: string; optional?: boolean },
): INodeProperties[] {
	return [
		{
			displayName: 'Items Input',
			name: 'itemsInput',
			type: 'options',
			noDataExpression: true,
			displayOptions: show(resource, operation),
			options: [
				{ name: 'Fill In Below', value: 'fields' },
				{ name: 'JSON', value: 'json' },
			],
			default: 'fields',
			description: 'Use JSON when the list of items comes from an earlier node',
		},
		{
			displayName: 'Items',
			name: 'items',
			type: 'fixedCollection',
			typeOptions: { multipleValues: true },
			placeholder: 'Add Item',
			default: {},
			displayOptions: { show: { resource: [resource], operation, itemsInput: ['fields'] } },
			options: [{ displayName: 'Item', name: 'item', values }],
			...(optional
				? { description: 'New items replace all items of the order. Leave it empty to keep them.' }
				: {}),
		},
		{
			displayName: 'Items (JSON)',
			name: 'itemsJson',
			type: 'json',
			default: '[]',
			displayOptions: { show: { resource: [resource], operation, itemsInput: ['json'] } },
			description: `A list of items with the field names of the Fulfillbot API, for example <code>${jsonExample}</code>${optional ? '. Leave it empty to keep the items as they are.' : ''}`,
		},
	];
}

export const qtyValue: INodeProperties = {
	displayName: 'Quantity',
	name: 'qty',
	type: 'number',
	typeOptions: { minValue: 1 },
	default: 1,
};

export const productIdValue: INodeProperties = {
	displayName: 'Product ID',
	name: 'productId',
	type: 'string',
	default: '',
	description: 'ID of a product from the Product or Inventory resource',
};

export const countryField = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Country Code',
	name: 'countryCode',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. US',
	displayOptions: show(resource, operation),
	description: 'Two-letter code of the destination country',
});

export function chargeFields(resource: string, operation: string[]): INodeProperties[] {
	return [
		{
			displayName:
				'This can use your wallet balance. When an order has no problems, we reserve its stock and hold the estimated shipping and handling fee. When our warehouse weighs the parcel, the fee is charged to your wallet automatically. If auto purchase is on and an order is short of stock, we place and pay for a purchase order automatically, within the limits you set.',
			name: 'chargesNotice',
			type: 'notice',
			default: '',
			displayOptions: show(resource, operation),
		},
		{
			displayName: 'I Understand the Charges',
			name: 'chargesConfirmed',
			type: 'boolean',
			noDataExpression: true,
			default: false,
			displayOptions: show(resource, operation),
			description:
				'Whether you agree that orders processed by this step can hold and charge your wallet balance as described above. The step does not run until you turn this on.',
		},
	];
}

export function idempotencyField(resource: string, operation: string[]): INodeProperties {
	return {
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: show(resource, operation),
		options: [
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				default: '',
				description:
					'Fulfillbot does an action only once per key and remembers the result for 24 hours, also when it was an error. Leave empty to use a key that covers automatic retries. Set your own, for example your order number, to also cover running a workflow again by hand.',
			},
		],
	};
}
