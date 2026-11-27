// Coverage item 10: shortcut guards. No global shortcut fires while typing in an input,
// while a modal is open, or on the 辞書 tab.
import { expect, it } from 'vitest';

import { click, open, openFirstProjectLines, press, screen, texts, the, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

const pressed = () => the('.megaphone').getAttribute('aria-pressed');

it('shortcuts do not fire while an input is focused', async () => {
	await open(
		fakeServer({
			projects: [
				project('企画A', [line('announcer', 'A行', { id: 'A' })]),
				project('企画B', [line('announcer', 'B行', { id: 'B' })])
			]
		})
	);
	const focused = () => texts('.list-pane .card.focused .name');
	await until(() => expect(focused()).toEqual(['企画A']));

	// open the create form and focus its input: the page sees an editable focus
	await click(screen.getByRole('button', { name: '新規' }));
	const name = the('.new-form input');
	name.focus();
	expect(document.activeElement).toBe(name);

	await press('j'); // would move the project cursor if it fired
	expect(focused()).toEqual(['企画A']);
});

it('shortcuts do not fire while a modal is open', async () => {
	await open(fakeServer({ projects: [project('企画A', [line('announcer', 'A行', { id: 'A' })])] }));
	await openFirstProjectLines();

	await press('o'); // open NewLineModal
	screen.getByLabelText('行テキスト');

	await press('n'); // must be swallowed by the modal guard
	expect(pressed()).toBe('false');
});

it('shortcuts do not fire on the 辞書 tab', async () => {
	await open(fakeServer({ projects: [project('企画A', [line('announcer', 'A行', { id: 'A' })])] }));
	await until(() => the('.list-pane .card.focused'));

	await click(screen.getByRole('button', { name: '辞書' }));
	await press('n'); // not the 台本 tab: ignored
	expect(pressed()).toBe('false');
});
