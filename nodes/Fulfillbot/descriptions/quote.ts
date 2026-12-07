import type { INodeProperties } from 'n8n-workflow';
import { idField, listFields, operationField } from './common';

export const quoteDescription: INodeProperties[] = [
	operationField(
		'quote',
		[
			{
				name: 'Get',
				value: 'get',
				action: 'Get a quote',
				description: 'Get a quote with its items and prices',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many quotes',
				description: 'List the quotes we sent you',
			},
		],
		'getAll',
	),
	idField('quote', ['get'], 'Quote', 'quoteId', 'searchQuotes'),
	...listFields('quote', ['getAll']),
];
