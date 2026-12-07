import type { IDataObject, ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import { apiRequest } from '../shared/transport';

type ListSearch = (
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
) => Promise<INodeListSearchResult>;

/** The API only changes or cancels orders that need attention, so the pickers of those operations offer only them. */
const CHANGES_ORDER = ['update', 'cancel'];

function orderFilter(context: ILoadOptionsFunctions): IDataObject {
	const operation = String(context.getCurrentNodeParameter('operation') ?? '');
	return CHANGES_ORDER.includes(operation) ? { status: 'NEEDS_ATTENTION' } : {};
}

/** The API has no text search, so the pickers show the newest records and load more while scrolling. */
function picker(
	path: string,
	labelFields: readonly string[],
	filterOf: (context: ILoadOptionsFunctions) => IDataObject = () => ({}),
): ListSearch {
	return async function (_filter, paginationToken) {
		const page = Number(paginationToken ?? 1);
		const { data, meta } = await apiRequest(this, {
			method: 'GET',
			path,
			qs: { page, ...filterOf(this) },
		});
		const results = (data as IDataObject[]).map((row) => ({
			name: [...new Set(labelFields.map((field) => row[field]).filter(Boolean))].join(' · '),
			value: String(row.id),
		}));
		return {
			results,
			paginationToken: page < (meta?.pageCount ?? 1) ? String(page + 1) : undefined,
		};
	};
}

export const listSearch = {
	searchOrders: picker('/orders', ['number', 'storeOrderNo', 'recipientName'], orderFilter),
	searchProducts: picker('/products', ['sku', 'title', 'variantLabel']),
	searchPurchaseOrders: picker('/purchase-orders', ['number', 'statusLabel']),
	searchShipments: picker('/shipments', ['number', 'statusLabel']),
	searchRequests: picker('/requests', ['number', 'kindLabel', 'statusLabel']),
	searchQuotes: picker('/quotes', ['number', 'statusLabel']),
};
