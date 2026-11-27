// Coverage item 7: a / i open TextEditModal with the caret at the end (a) or start (i);
// confirming an edit on a 演技 line runs /analyze again.
import { expect, it } from 'vitest';

import { bootLines, fill, press, screen, texts, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

const caretStand = () =>
	fakeServer({ projects: [project('企画A', [line('announcer', 'あいう', { id: 'a1' })])] });

it('a places the caret at the end of the text', async () => {
	await bootLines(caretStand());

	await press('a');
	const input = screen.getByLabelText<HTMLInputElement>('行テキスト');
	expect(document.activeElement).toBe(input);
	expect([input.selectionStart, input.selectionEnd]).toEqual([input.value.length, input.value.length]);
});

it('i places the caret at the start of the text', async () => {
	await bootLines(caretStand());

	await press('i');
	const input = screen.getByLabelText<HTMLInputElement>('行テキスト');
	expect(document.activeElement).toBe(input);
	expect([input.selectionStart, input.selectionEnd]).toEqual([0, 0]);
});

it('confirming an edit on a 演技 line re-runs /analyze', async () => {
	const server = fakeServer({
		projects: [project('企画A', [line('acting', '演技行', { id: 'x', script: [{ happy: 1 }] })])]
	});
	await bootLines(server);

	await press('a');
	const input = screen.getByLabelText('行テキスト');
	await fill(input, '書き換えた演技行');
	await press('Enter', input);

	expect(screen.queryByLabelText('行テキスト')).toBeNull(); // modal closed
	await until(() => expect(texts('.detail-pane .row .text')).toEqual(['書き換えた演技行']));
	expect(server.requests.some((r) => r.path === '/analyze' && r.text === '書き換えた演技行')).toBe(true);
});
