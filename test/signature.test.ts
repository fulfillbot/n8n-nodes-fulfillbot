import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isValidSignature } from '../nodes/shared/signature';

const SECRET = 'whsec_test';
const BODY = '{"id":"evt_1"}';
const NOW = 1_800_000_000;
const sign = (t: number, body = BODY, secret = SECRET) =>
	`t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

describe('isValidSignature', () => {
	it('accepts our signature within five minutes', () => {
		expect(isValidSignature(SECRET, sign(NOW), BODY, NOW)).toBe(true);
		expect(isValidSignature(SECRET, sign(NOW - 300), BODY, NOW)).toBe(true);
	});

	it.each([
		['a changed body', sign(NOW), `${BODY} `],
		['another secret', sign(NOW, BODY, 'whsec_other'), BODY],
		['an old request', sign(NOW - 301), BODY],
		['a request from the future', sign(NOW + 301), BODY],
		['no header', undefined, BODY],
		['a malformed header', `t=${NOW},v1=abc`, BODY],
		['no timestamp', sign(NOW).split(',')[1], BODY],
	])('rejects %s', (_name, header, body) => {
		expect(isValidSignature(SECRET, header, body, NOW)).toBe(false);
	});

	it('rejects everything when there is no secret', () => {
		expect(isValidSignature('', sign(NOW, BODY, ''), BODY, NOW)).toBe(false);
	});
});
