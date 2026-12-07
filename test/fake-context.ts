import type { IDataObject, IHttpRequestOptions } from 'n8n-workflow';

export interface FakeResponse {
	statusCode: number;
	body: unknown;
	headers?: IDataObject;
}

const NODE = {
	id: 'node-1',
	name: 'Fulfillbot',
	type: 'fulfillbot',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

/** A stand-in for n8n's `this`: records every request and reads parameters from a plain object. */
export function fakeContext(
	respond: (request: IHttpRequestOptions) => FakeResponse,
	parameters: IDataObject = {},
	extra: object = {},
) {
	const requests: IHttpRequestOptions[] = [];
	const staticData: IDataObject = {};
	const context = {
		getNode: () => NODE,
		getCredentials: async () => ({ apiKey: 'pak_test', baseUrl: 'https://api.test/v1/' }),
		getNodeParameter: (name: string, second?: unknown, third?: unknown) => {
			const fallback = typeof second === 'number' ? third : second;
			return name in parameters ? parameters[name] : fallback;
		},
		getWorkflow: () => ({ id: 'wf-1', name: 'Test', active: true }),
		getExecutionId: () => 'exec-1',
		getTimezone: () => 'UTC',
		getMode: () => 'trigger',
		getCurrentNodeParameter: () => undefined,
		getWorkflowDataProxy: () => ({ $runIndex: 0 }),
		getWorkflowStaticData: () => staticData,
		getInputData: () => [{ json: {} }],
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async (_credential: string, request: IHttpRequestOptions) => {
				requests.push(request);
				return respond(request);
			},
		},
		...extra,
	};
	return { context: context as never, requests, staticData };
}

export const ok = (data: unknown, meta?: object): FakeResponse => ({
	statusCode: 200,
	body: { success: true, data, ...(meta ? { meta } : {}) },
});
