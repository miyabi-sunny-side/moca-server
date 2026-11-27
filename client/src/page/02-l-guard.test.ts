// Coverage item 2: the `l` boundary guard. With no project open, or a project with zero
// lines, pressing `l` must not move focus into an empty 台本 column — the ring would land
// on nothing.
import { expect, it } from 'vitest';

import { open, press, texts, the, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

const focused = () => texts('.list-pane .card.focused .name');

it('l is a no-op while no project is open', async () => {
	await open(fakeServer({ projects: [project('企画A', [line('announcer', '行', { id: 'a1' })])] }));
	await until(() => expect(focused()).toEqual(['企画A']));
	await press('l');
	expect(the('.layout').dataset.activeCol).toBe('project');
	expect(focused()).toEqual(['企画A']);
});

it('l is a no-op for a project with zero lines', async () => {
	await open(fakeServer({ projects: [project('空企画', [])] }));
	await until(() => expect(focused()).toEqual(['空企画']));
	await press('Enter'); // open the empty project
	await until(() => the('.detail-pane .empty'));
	await press('l');
	expect(the('.layout').dataset.activeCol).toBe('project');
	expect(focused()).toEqual(['空企画']);
});
