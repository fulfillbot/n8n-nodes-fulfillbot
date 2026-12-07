import type { INodeProperties } from 'n8n-workflow';
import { listFields, operationField } from './common';

export const inventoryDescription: INodeProperties[] = [
	operationField(
		'inventory',
		[
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many inventory items',
				description: 'List your stock in our warehouse',
			},
		],
		'getAll',
	),
	...listFields('inventory', ['getAll']),
];
