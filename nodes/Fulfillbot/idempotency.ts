import { createHash, randomUUID } from 'node:crypto';
import type { IExecuteFunctions } from 'n8n-workflow';

const hashed = (...parts: unknown[]) =>
	`n8n-${createHash('sha256').update(JSON.stringify(parts)).digest('hex')}`;

/** One random id per input object: every try of one call gets the same object, another call gets another one. */
const callIds = new WeakMap<object, string>();

function callIdOf(input: object): string {
	const id = callIds.get(input) ?? randomUUID();
	callIds.set(input, id);
	return id;
}

/**
 * Same for every automatic retry of this item, different for everything else.
 * When an AI runs the node as a tool, n8n raises the run index with every try, and calls through an MCP trigger have no
 * execution id, so those calls are recognised by their input object. Running an execution again by hand is a new
 * execution, so it gets a new key.
 */
export function automaticKey(context: IExecuteFunctions, itemIndex: number): string {
	const executionId = context.getExecutionId();
	if (context.isToolExecution?.() || !executionId) {
		return hashed(
			'call',
			callIdOf(context.getInputData()[itemIndex].json),
			context.getNode().id,
			itemIndex,
		);
	}
	const { $runIndex } = context.getWorkflowDataProxy(itemIndex);
	return hashed(
		'run',
		context.getWorkflow().id,
		executionId,
		context.getNode().id,
		$runIndex,
		itemIndex,
	);
}

/** Any text works as the user's key, and the same text in another operation is another key. */
export function ownKey(text: string, resource: string, operation: string): string {
	return hashed('own', resource, operation, text);
}
