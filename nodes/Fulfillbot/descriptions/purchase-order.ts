import type { INodeProperties } from 'n8n-workflow';
import { idField, listFields, operationField } from './common';

export const purchaseOrderDescription: INodeProperties[] = [
	operationField(
		'purchaseOrder',
		[
			{
				name: 'Get',
				value: 'get',
				action: 'Get a purchase order',
				description: 'Get one of your purchase orders',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many purchase orders',
				description: 'List the purchase orders we placed for you',
			},
		],
		'getAll',
	),
	idField('purchaseOrder', ['get'], 'Purchase Order', 'purchaseOrderId', 'searchPurchaseOrders'),
	...listFields('purchaseOrder', ['getAll']),
];
