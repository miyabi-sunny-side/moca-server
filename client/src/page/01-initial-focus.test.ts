// Coverage item 1: initial focus. A single project must still show the vim cursor ring on
// the first project card, and j/k must stop at the boundary without the ring ever vanishing.
import { beforeEach, expect, it } from 'vitest';

import { open, press, texts, the, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

beforeEach(async () => {
	await open(fakeServer({ projects: [project('企画A', [line('announcer', 'こんにちは', { id: 'a1' })])] }));
});

const focused = () => texts('.list-pane .card.focused .name');

it('a lone project card gets the focus ring on load', async () => {
	await until(() => expect(focused()).toEqual(['企画A']));
	expect(the('.layout').dataset.activeCol).toBe('project');
});

it('j / k stop at the boundary and keep the ring visible', async () => {
	await until(() => expect(focused()).toEqual(['企画A']));
	await press('j');
	expect(focused()).toEqual(['企画A']);
	await press('k');
	expect(focused()).toEqual(['企画A']);
});
