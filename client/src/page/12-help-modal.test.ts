// Coverage item 12: the ? cheat-sheet. Opens from the ? key and the footer button, closes
// with Esc, and (like any modal) swallows other shortcuts while open.
import { expect, it } from 'vitest';

import { bootLines, click, press, screen, the } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

const stand = () => fakeServer({ projects: [project('企画A', [line('announcer', '一行目', { id: 'a1' })])] });

it('the ? key opens the cheat-sheet and Esc closes it', async () => {
	await bootLines(stand());
	expect(screen.queryByRole('dialog')).toBeNull();

	await press('?');
	expect(screen.getByRole('dialog').textContent).toContain('ショートカット');

	await press('Escape');
	expect(screen.queryByRole('dialog')).toBeNull();
});

it('the footer button opens the same cheat-sheet', async () => {
	await bootLines(stand());

	await click(screen.getByRole('button', { name: 'ショートカット一覧' }));
	const dialog = screen.getByRole('dialog');

	// the latest keymap is listed: keys added or changed must appear
	const keys = [...dialog.querySelectorAll('kbd')].map((kbd) => kbd.textContent);
	for (const key of ['Space', 'Enter', 'n', '?', 'a / i']) {
		expect(keys.filter((one) => one === key), key).toHaveLength(1);
	}

	await press('Escape');
	expect(screen.queryByRole('dialog')).toBeNull();
});

it('other shortcuts do not fire while the cheat-sheet is open', async () => {
	await bootLines(stand());

	await press('?');
	screen.getByRole('dialog');

	await press('n'); // must be swallowed by the modal guard
	expect(the('.megaphone').getAttribute('aria-pressed')).toBe('false');
});
