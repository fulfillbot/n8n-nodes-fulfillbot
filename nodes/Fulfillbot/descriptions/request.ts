import type { INodeProperties } from 'n8n-workflow';
import {
	countryField,
	idField,
	idempotencyField,
	itemFields,
	listFields,
	operationField,
	productIdValue,
	qtyValue,
	show,
} from './common';

const text = (displayName: string, name: string, description?: string): INodeProperties => ({
	displayName,
	name,
	type: 'string',
	default: '',
	...(description ? { description } : {}),
});
const note = text('Note', 'note');

export const requestDescription: INodeProperties[] = [
	operationField(
		'request',
		[
			{
				name: 'Create Reorder Request',
				value: 'createReorder',
				action: 'Create a reorder request',
				description:
					'Ask us to restock products at your agreed prices. This does not charge your wallet.',
			},
			{
				name: 'Create Sourcing Request',
				value: 'createSourcing',
				action: 'Create a sourcing request',
				description:
					'Ask us to find new products and quote them. This does not charge your wallet.',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a request',
				description: 'Get a sourcing or reorder request',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many requests',
				description: 'List your sourcing and reorder requests',
			},
		],
		'createSourcing',
	),
	idField('request', ['get'], 'Request', 'requestId', 'searchRequests'),
	...listFields('request', ['getAll']),
	countryField('request', ['createSourcing']),
	{
		displayName: 'Purpose',
		name: 'purpose',
		type: 'options',
		default: 'DROPSHIP_STOCK',
		displayOptions: show('request', ['createReorder', 'createSourcing']),
		options: [
			{ name: 'Amazon FBA', value: 'AMAZON_FBA' },
			{ name: 'Ship to Me', value: 'SHIP_TO_ME' },
			{ name: 'Stock for Dropshipping', value: 'DROPSHIP_STOCK' },
		],
		description: 'What the goods are for',
	},
	...itemFields(
		'request',
		['createSourcing'],
		[
			text('Details', 'specs', 'Size, colour, material and other details'),
			{
				...text('Product Link', 'productUrl', 'Link to the product you want'),
				placeholder: 'https://',
				required: true,
			},
			qtyValue,
			{
				displayName: 'Target Price (USD)',
				name: 'targetPriceUsd',
				type: 'number',
				typeOptions: { minValue: 0, numberPrecision: 2 },
				default: 0,
				description: 'Price per unit you are aiming for. Leave at 0 if you have none.',
			},
			{ ...text('Title', 'title'), required: true },
			text('Your SKU', 'sourceCustomerSku'),
		],
		{ jsonExample: '[{"productUrl": "https://www.example.com/mug", "title": "Mug", "qty": 100}]' },
	),
	...itemFields('request', ['createReorder'], [productIdValue, qtyValue], {
		jsonExample: '[{"productId": "cm3p4r0d0001xyz7k2m9q8w1", "qty": 100}]',
	}),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('request', ['createSourcing']),
		options: [
			{
				displayName: 'Needed By',
				name: 'neededBy',
				type: 'dateTime',
				default: '',
				description: 'When you need the goods. Only the date is used.',
			},
			note,
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('request', ['createReorder']),
		options: [note],
	},
	idempotencyField('request', ['createReorder', 'createSourcing']),
];
