import type { IDataObject, IHttpRequestMethods } from 'n8n-workflow';
import { toUtc } from './dates';
import {
	filledIn,
	InputError,
	optionalItems,
	type Read,
	requiredItems,
	textValues,
	toItem,
} from './items';

/** What a query or body builder can use. */
export interface Input {
	read: Read;
	/** Value of a resource locator */
	readId: (name: string) => string;
	timezone: string;
	/** The record as it is now, for operations with `readsFirst` */
	current: IDataObject;
}

export interface OperationSpec {
	method: IHttpRequestMethods;
	path: string;
	/** The resource locator that fills {id} */
	idParameter?: string;
	/** A paged list: uses Return All and Limit */
	list?: true;
	/** Sends an Idempotency-Key, so a retry can't do it twice */
	idempotent?: true;
	/** Can hold or charge wallet money: the user has to confirm it in the node */
	charges?: true;
	/** Reads the record before changing it, to keep what the user doesn't change */
	readsFirst?: true;
	qs?: (input: Input) => IDataObject;
	body?: (input: Input) => IDataObject;
}

const upper = (value: unknown) =>
	String(value ?? '')
		.trim()
		.toUpperCase();
const additional = (read: Read) => read('additionalFields', {}) as IDataObject;
const fieldsOf = (read: Read, names: readonly string[]): IDataObject =>
	Object.fromEntries(names.map((name) => [name, read(name, '')])) as IDataObject;

/** The rest of the address is under Additional Fields */
const ADDRESS_FIELDS = ['recipientName', 'address1', 'city'] as const;

function orderBody({ read }: Input): IDataObject {
	return {
		...filledIn({
			countryCode: upper(read('countryCode', '')),
			...fieldsOf(read, ADDRESS_FIELDS),
			...additional(read),
		}),
		lines: requiredItems(read),
	};
}

function currentLine({ productId, customerSku, title, qty }: IDataObject): IDataObject {
	return toItem({ productId, customerSku, title, qty });
}

/** An expression that finds nothing must not clear a field; an empty text or null does. */
function withoutMissing(values: unknown): IDataObject {
	return Object.fromEntries(
		Object.entries(values as IDataObject).filter(([, value]) => value !== undefined),
	);
}

/** The API replaces the whole order, so everything the user didn't change is sent again as it is. */
function updatedOrderBody({ read, current }: Input): IDataObject {
	const recipient = current.recipient as IDataObject;
	const { countryCode, ...changes } = textValues(withoutMissing(read('updateFields', {})));
	const items = optionalItems(read);
	return {
		storeOrderNo: current.storeOrderNo,
		buyerNote: current.buyerNote,
		recipientName: recipient.name,
		recipientCompany: recipient.company,
		recipientPhone: recipient.phone,
		recipientEmail: recipient.email,
		address1: recipient.address1,
		address2: recipient.address2,
		city: recipient.city,
		province: recipient.province,
		postalCode: recipient.postalCode,
		countryCode: countryCode === undefined ? (recipient.countryCode ?? '') : upper(countryCode),
		...changes,
		lines: items.length > 0 ? items : (current.lines as IDataObject[]).map(currentLine),
	};
}

function shipmentBody({ read }: Input): IDataObject {
	const kind = read('kind') as string;
	const { transportMode, province, postalCode, ...more } = additional(read);
	return {
		...filledIn({
			kind,
			countryCode: upper(read('countryCode', '')),
			// The API needs one
			transportMode: transportMode || 'AIR',
			...fieldsOf(read, kind === 'FBA' ? ['fbaWarehouseCode'] : ADDRESS_FIELDS),
			...(kind === 'FBA' ? {} : { province, postalCode }),
			...more,
		}),
		lines: requiredItems(read),
	};
}

function priceInCents(value: unknown): IDataObject {
	if (value === undefined || value === null || value === '') return {};
	const dollars = Number(value);
	if (Number.isNaN(dollars) || dollars < 0) {
		throw new InputError('Target Price must be a number in US dollars, for example 2.35');
	}
	return dollars === 0 ? {} : { targetPriceCents: Math.round(dollars * 100) };
}

function wholeCents(value: unknown): IDataObject {
	if (value === undefined || value === null || value === '') return {};
	const cents = Number(value);
	if (!Number.isInteger(cents) || cents < 0) {
		throw new InputError('targetPriceCents must be a whole number of US cents, for example 235');
	}
	return { targetPriceCents: cents };
}

function sourcingItem({ targetPriceUsd, targetPriceCents, ...item }: IDataObject): IDataObject {
	return { ...toItem(item), ...wholeCents(targetPriceCents), ...priceInCents(targetPriceUsd) };
}

function sourcingBody({ read }: Input): IDataObject {
	const { neededBy, ...rest } = additional(read);
	return {
		...filledIn({
			countryCode: upper(read('countryCode', '')),
			purpose: read('purpose') as string,
			neededBy: String(neededBy ?? '').slice(0, 10),
			...rest,
		}),
		items: requiredItems(read, sourcingItem),
	};
}

const get = (path: string, idParameter?: string): OperationSpec => ({
	method: 'GET',
	path,
	...(idParameter ? { idParameter } : {}),
});
const list = (path: string, qs?: OperationSpec['qs']): OperationSpec => ({
	method: 'GET',
	path,
	list: true,
	...(qs ? { qs } : {}),
});

export const OPERATIONS: Readonly<Record<string, Readonly<Record<string, OperationSpec>>>> = {
	account: { get: get('/me') },
	wallet: {
		getBalance: get('/wallet'),
		getTransactions: list('/wallet/ledger'),
		getTopUps: list('/wallet/top-ups'),
	},
	product: { get: get('/products/{id}', 'productId'), getAll: list('/products') },
	inventory: { getAll: list('/inventory') },
	skuMapping: {
		create: {
			method: 'POST',
			path: '/sku-mappings',
			idempotent: true,
			charges: true,
			body: ({ read, readId }) => ({
				...textValues({ customerSku: read('customerSku', '') as string }),
				productId: readId('productId'),
				move: (read('options', {}) as IDataObject).move ?? false,
			}),
		},
	},
	order: {
		get: get('/orders/{id}', 'orderId'),
		getAll: list('/orders', ({ read, timezone }) => {
			const { status, updatedSince } = read('filters', {}) as IDataObject;
			return filledIn({ status, updatedSince: toUtc(updatedSince, timezone, 'Updated Since') });
		}),
		preview: { method: 'POST', path: '/orders/preview', body: orderBody },
		create: { method: 'POST', path: '/orders', idempotent: true, charges: true, body: orderBody },
		update: {
			method: 'PATCH',
			path: '/orders/{id}',
			idParameter: 'orderId',
			idempotent: true,
			charges: true,
			readsFirst: true,
			body: updatedOrderBody,
		},
		cancel: {
			method: 'POST',
			path: '/orders/{id}/cancel',
			idParameter: 'orderId',
			idempotent: true,
			body: ({ read }) => filledIn({ reason: additional(read).reason }),
		},
	},
	purchaseOrder: {
		get: get('/purchase-orders/{id}', 'purchaseOrderId'),
		getAll: list('/purchase-orders'),
	},
	shipment: {
		get: get('/shipments/{id}', 'shipmentId'),
		getAll: list('/shipments'),
		estimate: {
			method: 'POST',
			path: '/shipments/estimate',
			body: ({ read }) => ({
				...filledIn({
					countryCode: upper(read('countryCode', '')),
					postalCode: additional(read).postalCode,
				}),
				lines: requiredItems(read),
			}),
		},
		create: { method: 'POST', path: '/shipments', idempotent: true, body: shipmentBody },
		cancel: {
			method: 'POST',
			path: '/shipments/{id}/cancel',
			idParameter: 'shipmentId',
			idempotent: true,
		},
		confirm: {
			method: 'POST',
			path: '/shipments/{id}/confirm',
			idParameter: 'shipmentId',
			idempotent: true,
			body: ({ read }) => textValues({ version: read('version', '') as string }),
		},
	},
	request: {
		get: get('/requests/{id}', 'requestId'),
		getAll: list('/requests'),
		createSourcing: {
			method: 'POST',
			path: '/requests/sourcing',
			idempotent: true,
			body: sourcingBody,
		},
		createReorder: {
			method: 'POST',
			path: '/requests/reorder',
			idempotent: true,
			body: ({ read }) => ({
				...filledIn({ purpose: read('purpose') as string, ...additional(read) }),
				items: requiredItems(read),
			}),
		},
	},
	quote: { get: get('/quotes/{id}', 'quoteId'), getAll: list('/quotes') },
};
