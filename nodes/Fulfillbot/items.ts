import type { IDataObject } from 'n8n-workflow';

/** Reads a node parameter of the current item. */
export type Read = (name: string, fallback?: unknown) => unknown;

/** A mistake in the node's settings: shown as it is, nothing was sent. */
export class InputError extends Error {}

/** The API takes text for codes, phone numbers and SKUs; earlier nodes often deliver them as numbers. */
export function textValues(values: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(values).map(([name, value]) => [
			name,
			value === null || value === undefined
				? ''
				: typeof value === 'number'
					? String(value)
					: value,
		]),
	);
}

/** Optional fields left empty aren't sent, so the API uses its own defaults. */
export function filledIn(values: IDataObject): IDataObject {
	return Object.fromEntries(Object.entries(textValues(values)).filter(([, value]) => value !== ''));
}

function quantity(value: unknown): number {
	const number = typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
	if (!Number.isInteger(number) || number < 1) {
		throw new InputError('Quantity must be a whole number of at least 1');
	}
	return number;
}

/** One line of an order, shipment or request in the API's format. */
export function toItem({ qty, ...rest }: IDataObject): IDataObject {
	return { ...filledIn(rest), qty: quantity(qty) };
}

function parseJson(value: unknown): unknown {
	if (value === null || value === undefined) return [];
	if (typeof value !== 'string') return value;
	if (value.trim() === '') return [];
	try {
		return JSON.parse(value);
	} catch {
		return undefined;
	}
}

function jsonItems(value: unknown): IDataObject[] {
	const parsed = parseJson(value);
	if (!Array.isArray(parsed)) {
		throw new InputError(
			'Items (JSON) must be a JSON array, for example [{"productId": "...", "qty": 1}]',
		);
	}
	if (parsed.some((item) => item === null || typeof item !== 'object')) {
		throw new InputError('Every item in Items (JSON) must be an object with a quantity');
	}
	return parsed as IDataObject[];
}

/** The lines from the form or from JSON; an empty list when there are none. */
export function optionalItems(
	read: Read,
	convert: (item: IDataObject) => IDataObject = toItem,
): IDataObject[] {
	const items =
		read('itemsInput', 'fields') === 'json'
			? jsonItems(read('itemsJson', '[]'))
			: (((read('items', {}) as IDataObject).item ?? []) as IDataObject[]);
	return items.map(convert);
}

export function requiredItems(
	read: Read,
	convert?: (item: IDataObject) => IDataObject,
): IDataObject[] {
	const items = optionalItems(read, convert);
	if (items.length === 0) throw new InputError('Add at least one item');
	return items;
}
