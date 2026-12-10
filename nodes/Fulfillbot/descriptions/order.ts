import type { INodeProperties } from 'n8n-workflow';
import {
	chargesField,
	countryField,
	idField,
	optionsField,
	itemFields,
	listFields,
	operationField,
	productIdValue,
	qtyValue,
	show,
} from './common';

const WITH_BODY = ['create', 'preview'];
const text = (displayName: string, name: string, description?: string): INodeProperties => ({
	displayName,
	name,
	type: 'string',
	default: '',
	...(description ? { description } : {}),
});
const CHANNEL_HELP =
	'A channelId from the Preview operation. Leave empty to use your shipping preference for the country.';
const JSON_EXAMPLE = '[{"customerSku": "TEE-BLK-M", "qty": 1}]';
const ITEM_VALUES: INodeProperties[] = [
	productIdValue,
	qtyValue,
	text('Title', 'title', 'Item name, for example from your store'),
	text(
		'Your SKU',
		'customerSku',
		'Matched to a product through your SKU mappings when Product ID is empty',
	),
];
const bodyText = (displayName: string, name: string, description?: string): INodeProperties => ({
	...text(displayName, name, description),
	required: true,
	displayOptions: show('order', WITH_BODY),
});

export const orderDescription: INodeProperties[] = [
	operationField(
		'order',
		[
			{
				name: 'Cancel',
				value: 'cancel',
				action: 'Cancel an order',
				description: 'Cancel an order that needs attention',
			},
			{
				name: 'Create',
				value: 'create',
				action: 'Create an order',
				description: 'Create a dropship order',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get an order',
				description: 'Get an order with its status, problems and tracking',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many orders',
				description: 'List your orders',
			},
			{
				name: 'Preview',
				value: 'preview',
				action: 'Preview an order',
				description: 'Check a new order without saving it: problems, shipping options and prices',
			},
			{
				name: 'Update',
				value: 'update',
				action: 'Update an order',
				description: 'Change an order that needs attention',
			},
		],
		'getAll',
	),
	idField('order', ['cancel', 'get', 'update'], 'Order', 'orderId', 'searchOrders'),
	...listFields('order', ['getAll']),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('order', ['getAll']),
		options: [
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'SHIPPED',
				options: [
					{ name: 'Cancelled', value: 'CANCELLED' },
					{ name: 'Needs Attention', value: 'NEEDS_ATTENTION' },
					{ name: 'Ready', value: 'READY' },
					{ name: 'Reserved', value: 'RESERVED' },
					{ name: 'Shipped', value: 'SHIPPED' },
					{ name: 'Waiting for Stock', value: 'BACKORDERED' },
					{ name: 'Weighed', value: 'WEIGHED' },
				],
			},
			{
				displayName: 'Updated Since',
				name: 'updatedSince',
				type: 'dateTime',
				default: '',
				description:
					'Only orders that changed at or after this time. Read as UTC when it has no time zone.',
			},
		],
	},
	countryField('order', WITH_BODY),
	// Without these three we can't ship the order: it would wait as "needs attention"
	bodyText('Recipient Name', 'recipientName'),
	bodyText('Address Line 1', 'address1'),
	bodyText('City', 'city'),
	...itemFields('order', WITH_BODY, ITEM_VALUES, { jsonExample: JSON_EXAMPLE }),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('order', WITH_BODY),
		options: [
			text('Address Line 2', 'address2'),
			text('Buyer Note', 'buyerNote'),
			text('Postal Code', 'postalCode'),
			text('Recipient Company', 'recipientCompany'),
			text('Recipient Email', 'recipientEmail'),
			text('Recipient Phone', 'recipientPhone'),
			text('Shipping Channel ID', 'channelId', CHANNEL_HELP),
			text('State or Province', 'province'),
			text(
				'Store Order Number',
				'storeOrderNo',
				'Your order number. It must be unique among your orders, so it also stops the same order from being created twice. Leave empty to use ours.',
			),
		],
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('order', ['update']),
		description:
			"The fields to change. Everything you don't change stays as it is, except the shipping channel: it goes back to your shipping preference for the country unless you set it here. A field you add and leave empty is cleared.",
		options: [
			text('Address Line 1', 'address1'),
			text('Address Line 2', 'address2'),
			text('Buyer Note', 'buyerNote'),
			text('City', 'city'),
			text('Country Code', 'countryCode', 'Two-letter code of the destination country'),
			text('Postal Code', 'postalCode'),
			text('Recipient Company', 'recipientCompany'),
			text('Recipient Email', 'recipientEmail'),
			text('Recipient Name', 'recipientName'),
			text('Recipient Phone', 'recipientPhone'),
			text('Shipping Channel ID', 'channelId', CHANNEL_HELP),
			text('State or Province', 'province'),
			text('Store Order Number', 'storeOrderNo', 'Orders from a connected store keep its number'),
		],
	},
	...itemFields('order', ['update'], ITEM_VALUES, { jsonExample: JSON_EXAMPLE, optional: true }),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('order', ['cancel']),
		options: [text('Reason', 'reason', 'Why you cancel the order. Our team can see it.')],
	},
	chargesField('order', ['create', 'update']),
	optionsField('order', ['cancel', 'create', 'update']),
];
