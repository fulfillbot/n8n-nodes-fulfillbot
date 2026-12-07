import type { INodeProperties } from 'n8n-workflow';
import { chargeFields, idempotencyField, idField, operationField, show } from './common';

const CREATE = show('skuMapping', ['create']);

export const skuMappingDescription: INodeProperties[] = [
	operationField(
		'skuMapping',
		[
			{
				name: 'Create',
				value: 'create',
				action: 'Create a SKU mapping',
				description:
					'Map your SKU to one of your products. Orders waiting for this SKU are matched again right away.',
			},
		],
		'create',
	),
	{
		displayName: 'Your SKU',
		name: 'customerSku',
		type: 'string',
		required: true,
		default: '',
		displayOptions: CREATE,
		description: 'The SKU as it appears on your orders',
	},
	idField('skuMapping', ['create'], 'Product', 'productId', 'searchProducts'),
	{
		displayName: 'Move If Already Mapped',
		name: 'move',
		type: 'boolean',
		default: false,
		displayOptions: CREATE,
		description: 'Whether to move the SKU to this product when it is already mapped to another one',
	},
	...chargeFields('skuMapping', ['create']),
	idempotencyField('skuMapping', ['create']),
];
