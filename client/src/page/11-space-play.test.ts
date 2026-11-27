// Coverage item 11: Space plays/stops the focused target through the same functions the
// buttons call. プロジェクト列 = the whole project as radio (.play-all active), 台本列 = the
// one line (.row.playing). A sound that lasts (silentWav) keeps the indicator on; the
// second Space stops it at once.
import { expect, it } from 'vitest';

import { all, bootLines, open, press, the, until } from '../testing/page';
import { fakeServer, line, project, silentWav } from '../testing/server';

const stand = () =>
	fakeServer({
		projects: [project('企画A', [line('announcer', '一行目', { id: 'a1' })])],
		sayAudio: silentWav()
	});

it('Space starts and stops whole-project radio from the プロジェクト column', async () => {
	const server = stand();
	await open(server);

	await until(() => expect(the('.list-pane .card.focused .name').textContent).toBe('企画A'));
	expect(server.requests.some((r) => r.path === '/say')).toBe(false);

	await press(' '); // start radio
	await until(() => the('.list-pane .card.focused .play-all.active'));
	await until(() => expect(server.requests.some((r) => r.path === '/say')).toBe(true));

	await press(' '); // stop radio
	expect(all('.list-pane .card.focused .play-all.active')).toHaveLength(0);
});

it('Space plays and stops the focused row in the 台本 column', async () => {
	const server = stand();
	await bootLines(server);

	const row = () => the('.detail-pane .row.focused');
	expect(row().querySelector('.text')!.textContent).toBe('一行目');
	expect(server.requests.some((r) => r.path === '/say')).toBe(false);

	await press(' '); // single play
	await until(() => expect(row().classList.contains('playing')).toBe(true));
	await until(() => expect(server.requests.some((r) => r.path === '/say')).toBe(true));

	await press(' '); // the same line is active: stop
	expect(row().classList.contains('playing')).toBe(false);
});
