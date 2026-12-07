import type { INodeProperties } from 'n8n-workflow';
import { listFields, operationField } from './common';

export const walletDescription: INodeProperties[] = [
	operationField(
		'wallet',
		[
			{
				name: 'Get Balance',
				value: 'getBalance',
				action: 'Get the wallet balance',
				description: 'Get your balance and the amount on hold',
			},
			{
				name: 'Get Many Top-Ups',
				value: 'getTopUps',
				action: 'Get many top ups',
				description:
					'List the times you added money to your wallet, including pending and rejected ones',
			},
			{
				name: 'Get Many Transactions',
				value: 'getTransactions',
				action: 'Get many transactions',
				description: 'List everything that changed your balance',
			},
		],
		'getBalance',
	),
	...listFields('wallet', ['getTopUps', 'getTransactions']),
];
