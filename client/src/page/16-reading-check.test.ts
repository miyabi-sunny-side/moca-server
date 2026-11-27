// Coverage item 16: 読みの確認. The ear button in the pane head runs the check for the open
// project and lists, per line, the original text, the AI's reading, what was heard, and the
// respelled text. A fix can be dismissed, playback tells the server which line it is so the
// fix keeps being used, and the row shows that its reading was fixed.
import { expect, it } from 'vitest';

import { all, bootLines, click, press, screen, the, until, within } from '../testing/page';
import { fakeServer, line, project, reading, silentWav, type Options, type Server } from '../testing/server';

const ICHINICHI = 'それでは今日も一日頑張りましょう。';
const FIXED = 'それでは今日もいちにち頑張りましょう。';

const fixedReading = () =>
	reading('fixed', ICHINICHI, {
		expected: 'それではきょうもいちにちがんばりましょう',
		heard: 'それではきょうもついたちがんばりましょう',
		spoken: FIXED,
		words: [{ surface: '一日', expected: 'いちにち', heard: 'ついたち', action: 'fixed' }]
	});

const fixture = (): Options => ({
	projects: [
		project(
			'イベント告知',
			[
				line('announcer', ICHINICHI, { id: 11 }),
				line('announcer', '十一月一日に出発します。', { id: 12 }),
				line('announcer', '明日は生物の授業があります。', { id: 13 }),
				line('announcer', '確認できない行です。', { id: 14 })
			],
			{ id: 1 }
		)
	],
	readingCheck: {
		11: fixedReading(),
		12: reading('ok', '十一月一日に出発します。', { expected: 'じゅういちがつついたちにしゅっぱつします' }),
		13: reading('kept', '明日は生物の授業があります。', {
			expected: 'あしたはせいぶつのじゅぎょうがあります',
			heard: 'あすはせいぶつのじゅぎょうがあります',
			words: [{ surface: '明日', expected: 'あした', heard: 'あす', action: 'kept' }]
		}),
		14: { failed: 'openai request failed: connection refused' }
	}
});

/** Opens the check, and waits for the line `text` to be listed in it. */
async function openCheck(text = ICHINICHI) {
	await click(screen.getByRole('button', { name: '読みを確認' }));
	const dialog = screen.getByRole('dialog');
	await until(() => resultOf(dialog, text));
	return dialog;
}

/** The result of the line `text` in the check. */
const resultOf = (dialog: HTMLElement, text: string) => {
	const found = all('.result', dialog).filter((one) => one.textContent!.includes(text));
	expect(found, text).toHaveLength(1);
	return found[0];
};
const checks = (server: Server) => server.requests.filter((r) => r.path === '/api/projects/1/reading/check');
const marks = () => all('.detail-pane .row .reading-mark');

it('the ear button checks the project and shows what was heard and how it was fixed', async () => {
	const server = fakeServer(fixture());
	await bootLines(server);
	const dialog = await openCheck();

	expect(checks(server)[0].json).toEqual({ force: false });

	// the fixed line: the original text, the word's two readings, the respelled text
	const fixed = resultOf(dialog, ICHINICHI).textContent;
	for (const shown of ['直した', '一日', 'ついたち', 'いちにち', FIXED]) expect(fixed).toContain(shown);

	// a difference the AI did not insist on is shown, but nothing was changed
	const kept = resultOf(dialog, '明日は生物の授業があります。');
	expect(kept.textContent).toContain('そのまま');
	expect(kept.textContent).toContain('あす');
	expect(within(kept).queryByRole('button', { name: '直しを外す' })).toBeNull();

	// a line that could not be checked says so, with the reason one step away
	const failed = resultOf(dialog, '確認できない行です。');
	expect(failed.textContent).toContain('確認できず');
	const why = the('details', failed) as HTMLDetailsElement;
	expect(why.open).toBe(false);
	await click(the('summary', why));
	expect(why.open).toBe(true);
	expect(why.textContent).toContain('connection refused');

	// correctly read lines are folded into one count
	const fine = the('details.fine', dialog) as HTMLDetailsElement;
	expect(the('summary', fine).textContent).toBe('読み違いなし 1 行');
	expect(fine.open).toBe(false);
	expect(fine.textContent).toContain('十一月一日に出発します。');
	await click(the('summary', fine));
	expect(fine.open).toBe(true);
	expect(fine.textContent).toContain('じゅういちがつついたちにしゅっぱつします');
});

it('closing the check leaves a mark on the row whose reading was fixed', async () => {
	await bootLines(fakeServer(fixture()));
	expect(marks()).toHaveLength(0);

	await openCheck();
	await press('Escape');
	expect(screen.queryByRole('dialog')).toBeNull();

	await until(() => expect(marks()).toHaveLength(1));
	const row = all('.detail-pane .row').find((one) => one.textContent!.includes(ICHINICHI))!;
	expect(the('.reading-mark', row).title).toBe(`読み上げ: ${FIXED}`);
	expect(the('.text', row).textContent).toBe(ICHINICHI); // the shown text is never the respelled one
});

it('a fix can be dismissed', async () => {
	const server = fakeServer(fixture());
	await bootLines(server);
	const dialog = await openCheck();

	await click(within(resultOf(dialog, ICHINICHI)).getByRole('button', { name: '直しを外す' }));
	await until(() => expect(resultOf(dialog, ICHINICHI).textContent).toContain('外した'));
	expect(within(resultOf(dialog, ICHINICHI)).queryByRole('button', { name: '直しを外す' })).toBeNull();
	expect(server.requests.some((r) => r.path === '/api/lines/11/reading/dismiss')).toBe(true);

	await press('Escape');
	await until(() => expect(marks()).toHaveLength(0));
});

it('checking again asks the server to redo every line', async () => {
	const server = fakeServer(fixture());
	await bootLines(server);
	const dialog = await openCheck();

	await click(within(dialog).getByRole('button', { name: '確かめ直す' }));
	await until(() => expect(checks(server)).toHaveLength(2));
	expect(checks(server)[1].json).toEqual({ force: true });
	await until(() => expect(resultOf(dialog, ICHINICHI).textContent).toContain('直した'));
});

it('a refused check tells why and changes nothing', async () => {
	await bootLines(
		fakeServer({ ...fixture(), readingCheck: { refuse: 'reading check is disabled (set READING_LISTEN_CMD in .env)' } })
	);
	await click(screen.getByRole('button', { name: '読みを確認' }));
	const dialog = screen.getByRole('dialog');
	await until(() => expect(within(dialog).getByRole('alert').textContent).toContain('READING_LISTEN_CMD'));
	expect(all('.result', dialog)).toHaveLength(0);
});

it('other shortcuts do not fire while the check is open', async () => {
	const server = fakeServer(fixture());
	await bootLines(server);
	await openCheck();
	await press('d');
	await press('d'); // dd would delete the focused line
	expect(server.store.projects[0].lines).toHaveLength(4);
	expect(server.requests.some((r) => r.method === 'DELETE')).toBe(false);
});

it('playback tells the server which line it is, so the fix keeps being used', async () => {
	const script = [{ text: '演技の行。', emotion: { honwaka: 40 } }];
	const server = fakeServer({
		projects: [
			project(
				'企画',
				[
					line('announcer', ICHINICHI, { id: 21, reading: fixedReading() }),
					line('acting', '演技の行。', { id: 22, script })
				],
				{ id: 2 }
			)
		],
		sayAudio: silentWav(1)
	});
	await bootLines(server);
	const says = (method: string) => server.requests.filter((r) => r.path === '/say' && r.method === method);
	const rows = all('.detail-pane .row');

	await click(within(rows[0]).getByRole('button', { name: '再生' }));
	await until(() => expect(says('GET')).toHaveLength(1));
	expect(says('GET')[0].query).toEqual({ text: ICHINICHI, line: '21' });

	await click(within(rows[1]).getByRole('button', { name: '再生' }));
	await until(() => expect(says('POST')).toHaveLength(1));
	expect(says('POST')[0].query).toEqual({ line: '22' });
	expect(says('POST')[0].json).toEqual(script);
});
