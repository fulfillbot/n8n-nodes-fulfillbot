import type { INodeProperties } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { Fulfillbot } from '../nodes/Fulfillbot/Fulfillbot.node';
import { FulfillbotTrigger } from '../nodes/FulfillbotTrigger/FulfillbotTrigger.node';

const action = new Fulfillbot().description.properties;
const trigger = new FulfillbotTrigger().description.properties;

const shownFor = (resource: string, operation: string) => (property: INodeProperties) =>
	property.displayOptions?.show?.resource?.includes(resource) === true &&
	property.displayOptions.show.operation?.includes(operation) === true;
const collection = (
	properties: INodeProperties[],
	name: string,
	filter: (property: INodeProperties) => boolean = () => true,
) =>
	(properties.find((property) => property.name === name && filter(property))?.options ?? []).map(
		(option) => option.name,
	);

/** What the n8n review asked for: optional parameters in a collection, notices only for short warnings */
describe('form', () => {
	it('keeps optional parameters in a collection', () => {
		const topLevel = [...action, ...trigger].map((property) => property.name);
		for (const name of ['transportMode', 'move', 'fetchRecord']) {
			expect(topLevel).not.toContain(name);
		}
		expect(collection(action, 'additionalFields', shownFor('shipment', 'create'))).toContain(
			'transportMode',
		);
		expect(collection(action, 'options', shownFor('skuMapping', 'create'))).toContain('move');
		expect(collection(action, 'options', shownFor('order', 'create'))).not.toContain('move');
		expect(collection(trigger, 'options')).toEqual(['fetchRecord']);
	});

	it('explains things in the fields, not in notices', () => {
		expect(action.filter((property) => property.type === 'notice')).toEqual([]);
		expect(
			trigger.filter((property) => property.type === 'notice').map((notice) => notice.displayName),
		).toEqual([
			'n8n subscribes to these events when you activate the workflow and unsubscribes when you deactivate it.',
		]);
	});

	it('says what can be charged next to every confirmation', () => {
		const confirmations = action.filter((property) => property.name === 'chargesConfirmed');
		expect(confirmations.length).toBeGreaterThan(0);
		for (const { description } of confirmations) {
			expect(description).toContain('hold the estimated shipping and handling fee');
			expect(description).toContain('charged to your wallet automatically');
			expect(description).toContain('place and pay for a purchase order automatically');
		}
	});

	it('says what an order update keeps', () => {
		const updateFields = action.find((property) => property.name === 'updateFields');
		expect(updateFields?.description).toContain('except the shipping channel');
	});
});
