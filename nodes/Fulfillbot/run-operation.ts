import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { sleep } from 'n8n-workflow';
import { apiList, apiRequest, type ApiRequest } from '../shared/transport';
import { automaticKey, ownKey } from './idempotency';
import { InputError, type Read } from './items';
import { type Input, OPERATIONS, type OperationSpec } from './operations';

export const CHARGES_NOT_CONFIRMED =
	'This step can use your wallet balance. Read the description of "I Understand the Charges" in the node and turn it on to run the step.';

/** Read unresolved: only the switch in the node counts, never an expression or a value an AI filled in. */
function chargesConfirmed(context: IExecuteFunctions, itemIndex: number): boolean {
	const value = context.getNodeParameter('chargesConfirmed', itemIndex, false, {
		rawExpressions: true,
	});
	return value === true;
}

function idReader(context: IExecuteFunctions, itemIndex: number): (name: string) => string {
	return (name) => {
		const value = context.getNodeParameter(name, itemIndex, '', { extractValue: true });
		const id = String(value ?? '').trim();
		if (id === '') throw new InputError('Choose a record or enter its ID');
		return id;
	};
}

function idempotencyKey(
	context: IExecuteFunctions,
	itemIndex: number,
	read: Read,
	resource: string,
	operation: string,
): string {
	const own = String((read('options', {}) as IDataObject).idempotencyKey ?? '').trim();
	return own === '' ? automaticKey(context, itemIndex) : ownKey(own, resource, operation);
}

async function changeRecord(
	context: IExecuteFunctions,
	spec: OperationSpec,
	request: Pick<ApiRequest, 'path' | 'itemIndex' | 'wait' | 'idempotencyKey'>,
	input: Omit<Input, 'current'>,
): Promise<IDataObject[]> {
	const current = spec.readsFirst
		? ((await apiRequest(context, { ...request, method: 'GET', idempotencyKey: undefined }))
				.data as IDataObject)
		: {};
	const { data } = await apiRequest(context, {
		...request,
		method: spec.method,
		...(spec.body ? { body: spec.body({ ...input, current }) } : {}),
	});
	return Array.isArray(data) ? data : [data];
}

export async function runOperation(
	context: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject[]> {
	const read: Read = (name, fallback) => context.getNodeParameter(name, itemIndex, fallback);
	const resource = String(read('resource'));
	const operation = String(read('operation'));
	const spec = OPERATIONS[resource]?.[operation];
	if (!spec) throw new InputError(`Unknown operation: ${resource} ${operation}`);
	if (spec.charges && !chargesConfirmed(context, itemIndex)) {
		throw new InputError(CHARGES_NOT_CONFIRMED);
	}
	const readId = idReader(context, itemIndex);
	const input = { read, readId, timezone: context.getTimezone() };
	const path = spec.idParameter
		? spec.path.replace('{id}', encodeURIComponent(readId(spec.idParameter)))
		: spec.path;
	// Whoever calls a tool gives up after a while and asks again, which would be a second order: fail at once instead
	const wait = context.isToolExecution?.()
		? undefined
		: async (ms: number) => await sleep(ms, context.getExecutionCancelSignal?.());
	if (spec.list) {
		const limit = read('returnAll', false) === true ? null : Number(read('limit', 50));
		const qs = spec.qs?.({ ...input, current: {} }) ?? {};
		return await apiList(context, { path, qs, itemIndex, wait }, limit);
	}
	const key = spec.idempotent
		? idempotencyKey(context, itemIndex, read, resource, operation)
		: undefined;
	return await changeRecord(context, spec, { path, itemIndex, wait, idempotencyKey: key }, input);
}
