import type { INodeProperties } from 'n8n-workflow';
import {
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

const text = (displayName: string, name: string, description?: string): INodeProperties => ({
	displayName,
	name,
	type: 'string',
	default: '',
	...(description ? { description } : {}),
});

const ADDRESS_FIELDS: Readonly<Record<string, INodeProperties>> = {
	recipientName: { ...text('Recipient Name', 'recipientName'), required: true },
	address1: { ...text('Address Line 1', 'address1'), required: true },
	city: { ...text('City', 'city'), required: true },
};

export const shipmentDescription: INodeProperties[] = [
	operationField(
		'shipment',
		[
			{
				name: 'Cancel',
				value: 'cancel',
				action: 'Cancel a shipment',
				description: 'Cancel a shipment you requested that we have not quoted yet',
			},
			{
				name: 'Confirm',
				value: 'confirm',
				action: 'Confirm a shipment',
				description:
					'Confirm the freight quote. This creates an amount due that you pay separately.',
			},
			{
				name: 'Create',
				value: 'create',
				action: 'Create a shipment',
				description: 'Request a shipment from your stock',
			},
			{
				name: 'Estimate',
				value: 'estimate',
				action: 'Estimate a shipment',
				description: 'List the shipping options and estimated prices without saving anything',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a shipment',
				description: 'Get a shipment with its boxes, prices and tracking numbers',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many shipments',
				description: 'List your shipments',
			},
		],
		'getAll',
	),
	idField('shipment', ['cancel', 'confirm', 'get'], 'Shipment', 'shipmentId', 'searchShipments'),
	...listFields('shipment', ['getAll']),
	{
		...text(
			'Version',
			'version',
			'The version from the Get operation. If the shipment changed since, you get an error and should read it again.',
		),
		required: true,
		displayOptions: show('shipment', ['confirm']),
	},
	{
		displayName: 'Ship To',
		name: 'kind',
		type: 'options',
		noDataExpression: true,
		default: 'WHOLESALE',
		displayOptions: show('shipment', ['create']),
		options: [
			{ name: 'Address', value: 'WHOLESALE' },
			{ name: 'Amazon FBA Warehouse', value: 'FBA' },
		],
	},
	countryField('shipment', ['create', 'estimate']),
	...['recipientName', 'address1', 'city'].map((name) => ({
		...ADDRESS_FIELDS[name],
		displayOptions: {
			show: { resource: ['shipment'], operation: ['create'], kind: ['WHOLESALE'] },
		},
	})),
	{
		...text(
			'FBA Warehouse Code',
			'fbaWarehouseCode',
			'Code of the Amazon warehouse, for example ONT8',
		),
		required: true,
		displayOptions: { show: { resource: ['shipment'], operation: ['create'], kind: ['FBA'] } },
	},
	...itemFields('shipment', ['create', 'estimate'], [productIdValue, qtyValue], {
		jsonExample: '[{"productId": "cm3p4r0d0001xyz7k2m9q8w1", "qty": 1}]',
	}),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('shipment', ['create']),
		options: [
			text('Address Line 2', 'address2'),
			text('FBA Shipment ID', 'fbaShipmentId'),
			text('Note', 'note'),
			text('Postal Code', 'postalCode', 'For a shipment to an address'),
			text('Recipient Phone', 'recipientPhone'),
			text(
				'Shipping Channel ID',
				'channelId',
				'A channelId from the Estimate operation. It decides the transport mode.',
			),
			text('State or Province', 'province', 'For a shipment to an address'),
			{
				displayName: 'Transport Mode',
				name: 'transportMode',
				type: 'options',
				default: 'AIR',
				options: [
					{ name: 'Air', value: 'AIR' },
					{ name: 'Express', value: 'EXPRESS' },
					{ name: 'Sea', value: 'SEA' },
					{ name: 'Truck', value: 'TRUCK' },
				],
				description:
					'How we ship the goods. Air is used when you do not set this. We choose the channel; to choose it yourself, add Shipping Channel ID.',
			},
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('shipment', ['estimate']),
		options: [
			text(
				'Postal Code',
				'postalCode',
				'Some countries are priced by postal code. Without it you get a price range.',
			),
		],
	},
	optionsField('shipment', ['cancel', 'confirm', 'create']),
];
