import { InputError } from './items';

const HAS_TIME_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Milliseconds that clocks in this zone are ahead of UTC at this moment. */
function offsetAt(time: number, zone: string): number {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-US', {
			timeZone: zone,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			second: 'numeric',
		})
			.formatToParts(time)
			.map(({ type, value }) => [type, Number(value)]),
	);
	const { year, month, day, hour, minute, second } = parts;
	return Date.UTC(year, month - 1, day, hour, minute, second) - Math.floor(time / 1000) * 1000;
}

/** n8n's date picker gives no time zone: such values are in the workflow's time zone, as in n8n's own nodes. */
export function toUtc(value: unknown, zone: string, label: string): string {
	const text = String(value ?? '').trim();
	if (text === '') return '';
	const zoned = HAS_TIME_ZONE.test(text) && !DATE_ONLY.test(text);
	const time = Date.parse(zoned ? text : DATE_ONLY.test(text) ? `${text}T00:00:00Z` : `${text}Z`);
	if (Number.isNaN(time)) throw new InputError(`${label} must be a date and time`);
	if (zoned) return new Date(time).toISOString();
	// The second look is for times near a daylight saving change
	const guess = time - offsetAt(time, zone);
	return new Date(time - offsetAt(guess, zone)).toISOString();
}
