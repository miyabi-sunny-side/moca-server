// Coverage item 3: h/l column switch, Enter opening a project, and Enter (only) toggling the
// 演技 accordion (announcer rows are a no-op). Space is the play/stop shortcut, so it must
// not toggle the accordion.
import { beforeEach, expect, it } from 'vitest';

import { all, open, openFirstProjectLines, press, texts, the } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

beforeEach(async () => {
	await open(
		fakeServer({
			projects: [
				project('企画A', [
					line('acting', '演技の行', { id: 'act', script: [{ happy: 1 }] }),
					line('announcer', 'アナの行', { id: 'ann' })
				])
			]
		})
	);
});

const column = () => the('.layout').dataset.activeCol;
const focusedRow = () => texts('.detail-pane .row.focused .text');
const expansions = () => all('.expansion').length;

it('h / l move the vim cursor between columns', async () => {
	await openFirstProjectLines(); // ends in the 台本 column
	expect(column()).toBe('line');
	await press('h');
	expect(column()).toBe('project');
	await press('l');
	expect(column()).toBe('line');
});

it('Enter toggles the 演技 accordion; Space does not; アナ rows are inert', async () => {
	await openFirstProjectLines(); // cursor on the first (acting) row
	expect(focusedRow()).toEqual(['演技の行']);

	await press('Enter'); // open
	expect(expansions()).toBe(1);
	await press('Enter'); // close
	expect(expansions()).toBe(0);

	await press(' '); // Space on a closed row must not open it
	expect(expansions()).toBe(0);

	await press('j'); // move to the announcer row
	expect(focusedRow()).toEqual(['アナの行']);
	await press('Enter'); // no-op on announcer
	expect(expansions()).toBe(0);
});
