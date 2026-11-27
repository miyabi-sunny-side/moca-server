// Coverage item 6: o / O open NewLineModal and insert at the right slot.
import { expect, it } from 'vitest';

import { bootLines, fill, press, screen, texts, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

const stand = () =>
	fakeServer({
		projects: [
			project('企画A', [line('announcer', 'A行', { id: 'A' }), line('announcer', 'B行', { id: 'B' })])
		]
	});

const lineTexts = () => texts('.detail-pane .row .text');

it('o inserts a new line below the cursor', async () => {
	await bootLines(stand()); // cursor on A

	await press('o');
	const input = screen.getByLabelText('行テキスト');
	await fill(input, 'C行');
	await press('Enter', input);

	await until(() => expect(lineTexts()).toEqual(['A行', 'C行', 'B行']));
});

it('O inserts a new line above the cursor', async () => {
	await bootLines(stand()); // cursor on A

	await press('O');
	const input = screen.getByLabelText('行テキスト');
	await fill(input, 'C行');
	await press('Enter', input);

	await until(() => expect(lineTexts()).toEqual(['C行', 'A行', 'B行']));
});
