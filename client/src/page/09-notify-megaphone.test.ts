// Coverage item 9: n toggles the header notify megaphone. The pressed state is the user's
// subscription intent; `connecting` / `on` follow the actual SSE lifecycle. A sleep-sized gap
// in the clock or a network recovery must replace a possibly stale stream.
import { expect, it, vi } from 'vitest';

import { eventSources, open, press, the, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

it('megaphone tracks the connection and recovers after sleep or network loss', async () => {
	// the page's clock and its wake check (every 5 seconds) stand still until the test moves them
	vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
	const server = fakeServer({ projects: [project('企画A', [line('announcer', '行', { id: 'a1' })])] });
	await open(server);
	await until(() => the('.list-pane .card.focused'));

	const megaphone = () => the('.megaphone');
	const label = () => megaphone().getAttribute('aria-label');
	const has = (name: string) => megaphone().classList.contains(name);
	expect(megaphone().getAttribute('aria-pressed')).toBe('false');

	await press('n');
	expect(megaphone().getAttribute('aria-pressed')).toBe('true');
	expect(label()).toBe('通知に接続中、押すと解除');
	expect([has('connecting'), has('on')]).toEqual([true, false]);
	expect(eventSources()).toHaveLength(1);

	eventSources()[0].open();
	await until(() => expect(label()).toBe('通知購読中、押すと解除'));
	expect([has('connecting'), has('on')]).toEqual([false, true]);

	eventSources()[0].fail();
	await until(() => expect(label()).toBe('通知に接続中、押すと解除'));
	expect(has('connecting')).toBe(true);

	// the machine sleeps for 31 seconds: on waking, the next wake check sees the gap
	eventSources()[0].open();
	vi.setSystemTime(Date.now() + 31_000);
	vi.advanceTimersByTime(5_000);
	await until(() => expect(eventSources()).toHaveLength(2));
	expect(eventSources()[0].closed).toBe(true);
	await until(() => expect(has('connecting')).toBe(true));

	eventSources()[1].open();
	await until(() => expect(has('on')).toBe(true));

	window.dispatchEvent(new Event('online'));
	await until(() => expect(eventSources()).toHaveLength(3));
	expect(eventSources()[1].closed).toBe(true);
	eventSources()[2].open();

	eventSources()[2].message('復旧後の通知');
	await until(() =>
		expect(
			server.requests.some((r) => r.method === 'POST' && r.path === '/say' && r.text === '復旧後の通知')
		).toBe(true)
	);

	await press('n');
	expect(megaphone().getAttribute('aria-pressed')).toBe('false');
	expect(has('on')).toBe(false);
	expect(eventSources()[2].closed).toBe(true);

	window.dispatchEvent(new Event('online'));
	expect(eventSources()).toHaveLength(3);
});
