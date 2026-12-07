import type { IDataObject, INodePropertyOptions, JsonObject } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { type ApiContext, apiList, apiRequest } from '../shared/transport';

export const EVENT_OPTIONS: INodePropertyOptions[] = [
	{ name: 'New Quote', value: 'quote.created', description: 'We sent you a quote' },
	{
		name: 'Order Needs Payment',
		value: 'order.awaiting_payment',
		description: 'Your balance did not cover the shipping fee, so the order waits for a top-up',
	},
	{
		name: 'Order Status Changed',
		value: 'order.status_changed',
		description: 'An order was created or its status changed',
	},
	{
		name: 'Purchase Order Status Changed',
		value: 'purchase_order.status_changed',
		description: 'A purchase order was created or its status changed',
	},
	{
		name: 'Shipment Status Changed',
		value: 'shipment.status_changed',
		description: 'A shipment was created or its status changed',
	},
	{
		name: 'Shipment Tracking Added',
		value: 'shipment.tracking_updated',
		description: 'Tracking numbers were added to a shipment',
	},
	{
		name: 'Top-Up Approved',
		value: 'wallet.top_up_approved',
		description: 'Money was added to your wallet',
	},
];

/** Where the record of an event is, by the first part of its type. */
const RECORD_PATHS: Readonly<Record<string, string>> = {
	order: '/orders',
	purchase_order: '/purchase-orders',
	shipment: '/shipments',
	quote: '/quotes',
};

/** Our server waits 10 seconds for an answer, then sends the event again. */
const TIMEOUT = 5000;
/** Errors that stay the same when the event is sent again. */
const PERMANENT = ['401', '403', '404'];

async function readRecord(
	context: ApiContext,
	eventType: string,
	id: string,
): Promise<IDataObject | null> {
	const path = RECORD_PATHS[eventType.split('.')[0]];
	if (path) {
		const { data } = await apiRequest(context, {
			method: 'GET',
			path: `${path}/${encodeURIComponent(id)}`,
			timeout: TIMEOUT,
		});
		return data as IDataObject;
	}
	if (eventType !== 'wallet.top_up_approved') return null;
	const topUps = await apiList(context, { path: '/wallet/top-ups', timeout: TIMEOUT }, 50);
	return topUps.find((topUp) => topUp.id === id) ?? null;
}

/**
 * The record of an event. When it can't be read for good (deleted, key without access), the workflow still starts, with
 * the reason. Other errors are passed on, so Fulfillbot sends the event again later.
 */
export async function fetchRecord(
	context: ApiContext,
	eventType: string,
	id: string,
): Promise<IDataObject> {
	try {
		return { record: await readRecord(context, eventType, id) };
	} catch (error) {
		if (error instanceof NodeApiError && PERMANENT.includes(error.httpCode ?? '')) {
			return { record: null, recordError: error.message };
		}
		throw new NodeApiError(context.getNode(), error as JsonObject);
	}
}
