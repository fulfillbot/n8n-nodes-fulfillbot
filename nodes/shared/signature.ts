import { createHmac, timingSafeEqual } from 'node:crypto';

export const SIGNATURE_HEADER = 'x-webhook-signature';
const TOLERANCE_SECONDS = 300;
const HEADER_PATTERN = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/;

/** X-Webhook-Signature: t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<raw body>" in hex>. */
export function isValidSignature(
	secret: string,
	header: string | undefined,
	rawBody: string,
	nowSeconds: number,
): boolean {
	const match = HEADER_PATTERN.exec(header ?? '');
	if (!secret || !match) return false;
	const [, timestamp, given] = match;
	if (Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) return false;
	const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest();
	return timingSafeEqual(Buffer.from(given, 'hex'), expected);
}
