import type { IDataObject, IHookFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';
import { apiList, apiRequest } from '../shared/transport';

const MAX_DESCRIPTION_LENGTH = 100;

interface Subscription {
	endpointId?: string;
	signingSecret?: string;
}

const storedIn = (context: IHookFunctions) => context.getWorkflowStaticData('node') as Subscription;

/** n8n saves this object itself, so it has to be changed in place. */
function forget(context: IHookFunctions): void {
	const stored = storedIn(context);
	delete stored.endpointId;
	delete stored.signingSecret;
}

async function deleteEndpoint(context: IHookFunctions, id: string): Promise<void> {
	try {
		await apiRequest(context, {
			method: 'DELETE',
			path: `/webhooks/${encodeURIComponent(id)}`,
			wait: sleep,
		});
	} catch (error) {
		const alreadyGone = error instanceof NodeApiError && error.httpCode === '404';
		if (!alreadyGone) throw new NodeApiError(context.getNode(), error as JsonObject);
	}
}

const sameEvents = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();

/** Every endpoint of this key that belongs to this node: by the saved id, or by this webhook URL. */
async function ownEndpoints(context: IHookFunctions): Promise<IDataObject[]> {
	const url = context.getNodeWebhookUrl('default');
	const { endpointId } = storedIn(context);
	const endpoints = await apiList(context, { path: '/webhooks' }, null);
	return endpoints.filter((endpoint) => endpoint.url === url || endpoint.id === endpointId);
}

async function deleteAll(context: IHookFunctions, endpoints: IDataObject[]): Promise<void> {
	for (const endpoint of endpoints) await deleteEndpoint(context, String(endpoint.id));
	forget(context);
}

/** True when the endpoint is there and right. Otherwise removes what is left of it, so `create` starts clean. */
export async function checkExists(this: IHookFunctions): Promise<boolean> {
	const events = this.getNodeParameter('events', []) as string[];
	const { endpointId, signingSecret } = storedIn(this);
	const endpoints = await ownEndpoints(this);
	const current = endpoints.find(
		(endpoint) =>
			endpoint.id === endpointId &&
			endpoint.url === this.getNodeWebhookUrl('default') &&
			endpoint.active === true &&
			sameEvents(endpoint.events as string[], events),
	);
	if (current && signingSecret && endpoints.length === 1) return true;
	await deleteAll(this, endpoints);
	return false;
}

export async function create(this: IHookFunctions): Promise<boolean> {
	const url = this.getNodeWebhookUrl('default') ?? '';
	if (!url.startsWith('https://')) {
		throw new NodeOperationError(
			this.getNode(),
			'Fulfillbot can only send events to a public https address',
			{
				description: `This n8n uses ${url || 'no address'}. On a self-hosted n8n, set N8N_WEBHOOK_URL (WEBHOOK_URL in older versions) to its public https address.`,
			},
		);
	}
	const { data } = await apiRequest(this, {
		method: 'POST',
		path: '/webhooks',
		body: {
			url,
			events: this.getNodeParameter('events', []) as string[],
			description: `n8n: ${this.getWorkflow().name ?? 'workflow'}`.slice(0, MAX_DESCRIPTION_LENGTH),
		},
	});
	const created = data as IDataObject;
	Object.assign(storedIn(this), {
		endpointId: created.id,
		signingSecret: created.signingSecret,
	});
	return true;
}

/**
 * Looks the endpoint up by its URL too: n8n saves our id only after every trigger of the workflow is registered, so when
 * another trigger fails, the id is gone although the endpoint exists.
 */
export async function remove(this: IHookFunctions): Promise<boolean> {
	await deleteAll(this, await ownEndpoints(this));
	return true;
}
