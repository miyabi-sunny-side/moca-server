// Coverage item 5: dd. Deletes with no ConfirmModal, moves the cursor to the next row (or the
// previous if it was the last), and yanks the deleted line so p restores it.
import { expect, it } from 'vitest';

import { all, bootLines, press, screen, texts, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

const stand = () =>
	fakeServer({
		projects: [
			project('企画A', [
				line('announcer', 'A行', { id: 'A' }),
				line('announcer', 'B行', { id: 'B' }),
				line('announcer', 'C行', { id: 'C' })
			])
		]
	});

const rows = () => all('.detail-pane .row').length;
const focusedRow = () => texts('.detail-pane .row.focused .text');

it('dd deletes without confirm and moves the cursor to the next row', async () => {
	const server = stand();
	await bootLines(server); // cursor on A

	await press('d');
	await press('d');

	await until(() => expect(rows()).toBe(2));
	expect(screen.queryByRole('dialog')).toBeNull(); // no ConfirmModal
	const deletes = server.requests.filter((r) => r.method === 'DELETE' && r.path.includes('/lines/'));
	expect(deletes.pop()!.path).toBe('/api/lines/A');
	await until(() => expect(focusedRow()).toEqual(['B行'])); // the cursor followed to B
});

it('dd on the last row moves the cursor to the previous row', async () => {
	await bootLines(stand());
	await press('j');
	await press('j'); // cursor on C (last)
	expect(focusedRow()).toEqual(['C行']);

	await press('d');
	await press('d');

	await until(() => expect(rows()).toBe(2));
	await until(() => expect(focusedRow()).toEqual(['B行']));
});

it('the deleted line lands in the yank register and p restores it', async () => {
	await bootLines(stand()); // cursor on A

	await press('d');
	await press('d'); // delete A, cursor -> B
	await until(() => expect(rows()).toBe(2));

	await press('p'); // paste A below B
	await until(() => expect(rows()).toBe(3));
	expect(texts('.detail-pane .row .text')[1]).toBe('A行');
});
