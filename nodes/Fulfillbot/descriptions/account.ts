import type { INodeProperties } from 'n8n-workflow';
import { operationField } from './common';

export const accountDescription: INodeProperties[] = [
	operationField(
		'account',
		[
			{
				name: 'Get',
				value: 'get',
				action: 'Get the account',
				description: 'Get the account and permissions of the API key',
			},
		],
		'get',
	),
];
