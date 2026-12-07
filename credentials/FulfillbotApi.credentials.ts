import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class FulfillbotApi implements ICredentialType {
	name = 'fulfillbotApi';

	displayName = 'Fulfillbot API';

	icon: Icon = { light: 'file:../icons/fulfillbot.svg', dark: 'file:../icons/fulfillbot.svg' };

	documentationUrl = 'https://docs.fulfillbot.com/developers/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'In the Fulfillbot portal, open Settings > API access and create a key. Choose "Full access" to use every operation and the trigger.',
		},
		{
			displayName: 'API Base URL',
			name: 'baseUrl',
			type: 'string',
			required: true,
			default: 'https://api.fulfillbot.com/v1',
			description: 'Leave this as it is unless Fulfillbot support asks you to change it',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.baseUrl}}', url: '/me' },
	};
}
