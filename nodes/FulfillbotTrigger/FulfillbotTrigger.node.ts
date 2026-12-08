import type {
	IDataObject,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { SIGNATURE_HEADER, isValidSignature } from '../shared/signature';
import { EVENT_OPTIONS, fetchRecord } from './events';
import { checkExists, create, remove } from './subscription';

const TEST_EVENT = 'webhook.test';

interface FulfillbotEvent {
	id: string;
	type: string;
	createdAt: string;
	data: { id: string; status: string };
}

/** n8n keeps the unparsed body on the request; the signature covers exactly those bytes. */
function rawBodyOf(context: IWebhookFunctions): string {
	const { rawBody } = context.getRequestObject() as unknown as { rawBody?: Buffer };
	return rawBody?.toString('utf8') ?? '';
}

export class FulfillbotTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Fulfillbot Trigger',
		name: 'fulfillbotTrigger',
		icon: { light: 'file:../../icons/fulfillbot.svg', dark: 'file:../../icons/fulfillbot.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description:
			'Starts the workflow when an order, shipment, quote or top-up changes in Fulfillbot',
		defaults: { name: 'Fulfillbot Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'fulfillbotApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName:
					'n8n subscribes to these events when you activate the workflow and unsubscribes when you deactivate it.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				options: EVENT_OPTIONS,
				default: ['order.status_changed'],
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				options: [
					{
						displayName: 'Fetch Full Record',
						name: 'fetchRecord',
						type: 'boolean',
						default: true,
						description:
							'Whether to add the complete order, shipment, quote, purchase order or top-up to the output. Fulfillbot only sends its ID and new status, so this is on unless you turn it off here.',
					},
				],
			},
		],
	};

	webhookMethods = { default: { checkExists, create, delete: remove } };

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const rawBody = rawBodyOf(this);
		const { signingSecret } = this.getWorkflowStaticData('node') as { signingSecret?: string };
		const header = this.getHeaderData()[SIGNATURE_HEADER];
		const signature = Array.isArray(header) ? header[0] : header;
		if (!isValidSignature(signingSecret ?? '', signature, rawBody, Math.floor(Date.now() / 1000))) {
			this.getResponseObject().status(401).json({ error: 'Invalid signature' });
			return { noWebhookResponse: true };
		}
		const event = JSON.parse(rawBody) as FulfillbotEvent;
		// A test event from the portal is only useful while someone is listening in the editor
		if (event.type === TEST_EVENT && this.getMode() !== 'manual') return { webhookResponse: 'OK' };
		const options = this.getNodeParameter('options', {}) as IDataObject;
		const fetched =
			(options.fetchRecord ?? true) === true
				? await fetchRecord(this, event.type, event.data.id)
				: {};
		const json: IDataObject = {
			eventId: event.id,
			event: event.type,
			createdAt: event.createdAt,
			recordId: event.data.id,
			status: event.data.status,
			...fetched,
		};
		return { workflowData: [[{ json }]] };
	}
}
