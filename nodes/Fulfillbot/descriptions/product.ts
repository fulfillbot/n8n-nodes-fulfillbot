import type { INodeProperties } from 'n8n-workflow';
import { idField, listFields, operationField } from './common';

export const productDescription: INodeProperties[] = [
	operationField(
		'product',
		[
			{
				name: 'Get',
				value: 'get',
				action: 'Get a product',
				description: 'Get one of your products',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many products',
				description: 'List your products, one item per variant',
			},
		],
		'getAll',
	),
	idField('product', ['get'], 'Product', 'productId', 'searchProducts'),
	...listFields('product', ['getAll']),
];
