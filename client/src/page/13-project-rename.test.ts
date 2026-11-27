// Coverage item 13: a / i in the プロジェクト column edit the focused project's title (caret
// at the end / start), even when that project is not open. Committing sends PATCH
// /api/projects/:id { name } for the focused project, and the list shows the new name.
import { expect, it } from 'vitest';

import { all, fill, open, press, screen, texts, the, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

const one = () => fakeServer({ projects: [project('企画A', [line('announcer', '行', { id: 'a1' })])] });
const focused = () => texts('.list-pane .card.focused .name');

it('a opens the project-title editor with the caret at the end', async () => {
	await open(one());
	await until(() => expect(focused()).toEqual(['企画A']));

	await press('a');
	const input = screen.getByLabelText<HTMLInputElement>('プロジェクト名');
	expect(document.activeElement).toBe(input);
	expect(all('.notice')).toHaveLength(0); // no re-analyze notice here
	expect([input.selectionStart, input.selectionEnd]).toEqual([input.value.length, input.value.length]);
});

it('i opens the project-title editor with the caret at the start', async () => {
	await open(one());
	await until(() => expect(focused()).toEqual(['企画A']));

	await press('i');
	const input = screen.getByLabelText<HTMLInputElement>('プロジェクト名');
	expect(document.activeElement).toBe(input);
	expect([input.selectionStart, input.selectionEnd]).toEqual([0, 0]);
});

it('a / i edit an unopened project and PATCH the focused id', async () => {
	const server = fakeServer({
		projects: [
			project('企画A', [line('announcer', 'a', { id: 'a1' })]),
			project('企画B', [line('announcer', 'b', { id: 'b1' })])
		]
	});
	await open(server);
	await until(() => expect(focused()).toEqual(['企画A']));
	const bId = server.store.projects[1].id;

	// the cursor moves to 企画B without opening it (no Enter): the workspace stays on the
	// placeholder, so the focused but unopened project is the one edited
	await press('j');
	expect(focused()).toEqual(['企画B']);
	the('.placeholder');

	await press('a');
	const input = screen.getByLabelText<HTMLInputElement>('プロジェクト名');
	expect(input.value).toBe('企画B');
	await fill(input, '企画B改');
	await press('Enter', input);

	expect(screen.queryByLabelText('プロジェクト名')).toBeNull(); // modal closed
	const patch = server.requests.find((r) => r.method === 'PATCH' && r.path.startsWith('/api/projects/'))!;
	expect(patch.path).toBe(`/api/projects/${bId}`); // the focused project, not 企画A
	expect(patch.json).toEqual({ name: '企画B改' });

	await until(() => expect(texts('.list-pane .card .name')).toContain('企画B改'));
});
