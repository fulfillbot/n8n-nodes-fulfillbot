import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { descriptions } from './descriptions';
import { filledIn, InputError } from './items';
import { listSearch } from './list-search';
import { runOperation } from './run-operation';

function toNodeError(
	context: IExecuteFunctions,
	error: Error,
	itemIndex: number,
): NodeApiError | NodeOperationError {
	return error instanceof InputError || error instanceof NodeOperationError
		? new NodeOperationError(context.getNode(), error, { itemIndex })
		: new NodeApiError(context.getNode(), error as unknown as JsonObject, { itemIndex });
}

/**
 * What a workflow needs to react to a failed item: the message, our stable error code and the details.
 * It has to be the only key of the item's JSON: n8n then sends the item to the error output. An `error` on the item
 * itself would do that too, but n8n then reduces the JSON to the message.
 */
function errorDetails(error: NodeApiError | NodeOperationError): IDataObject {
	return filledIn({
		message: error.message,
		code: error.errorResponse?.code as string,
		description: error.description,
	});
}

export class Fulfillbot implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Fulfillbot',
		name: 'fulfillbot',
		icon: { light: 'file:../../icons/fulfillbot.svg', dark: 'file:../../icons/fulfillbot.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Source products, create dropship orders and ship stock with Fulfillbot',
		defaults: { name: 'Fulfillbot' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'fulfillbotApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Inventory', value: 'inventory' },
					{ name: 'Order', value: 'order' },
					{ name: 'Product', value: 'product' },
					{ name: 'Purchase Order', value: 'purchaseOrder' },
					{ name: 'Quote', value: 'quote' },
					{ name: 'Request', value: 'request' },
					{ name: 'Shipment', value: 'shipment' },
					{ name: 'SKU Mapping', value: 'skuMapping' },
					{ name: 'Wallet', value: 'wallet' },
				],
				default: 'order',
			},
			...descriptions,
		],
	};

	methods = { listSearch };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const results: INodeExecutionData[] = [];
		for (let itemIndex = 0; itemIndex < this.getInputData().length; itemIndex++) {
			try {
				const records = await runOperation(this, itemIndex);
				results.push(...records.map((json) => ({ json, pairedItem: { item: itemIndex } })));
			} catch (error) {
				const nodeError = toNodeError(this, error, itemIndex);
				if (!this.continueOnFail()) throw nodeError;
				results.push({ json: { error: errorDetails(nodeError) }, pairedItem: { item: itemIndex } });
			}
		}
		return [results];
	}
}
