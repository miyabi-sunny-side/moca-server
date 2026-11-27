// Coverage item 4: yy then p / P. A yank followed by paste must add the yanked line (POST)
// and reorder (PUT) so the copy sits at the right slot.
import { expect, it } from 'vitest';

import { all, bootLines, press, until } from '../testing/page';
import { fakeServer, line, project, type Request } from '../testing/server';

const stand = () =>
	fakeServer({
		projects: [
			project('企画A', [line('announcer', 'A行', { id: 'A' }), line('announcer', 'B行', { id: 'B' })])
		]
	});

const reorderOf = (requests: Request[]) =>
	requests.filter((r) => r.method === 'PUT' && r.path.endsWith('/lines/order')).pop()!;
const addOf = (requests: Request[]) =>
	requests.filter((r) => r.method === 'POST' && r.path.endsWith('/lines')).pop()!;
const rows = () => all('.detail-pane .row').length;

it('yy then p pastes the copy below the cursor', async () => {
	const server = stand();
	await bootLines(server); // cursor on A

	await press('y');
	await press('y');
	await press('p');

	await until(() => expect(rows()).toBe(3));
	expect(addOf(server.requests).json).toMatchObject({ mode: 'announcer', text: 'A行' });
	const order = reorderOf(server.requests).json.order;
	expect(order).toHaveLength(3);
	expect(order[0]).toBe('A');
	expect(order[2]).toBe('B');
	expect(['A', 'B']).not.toContain(order[1]); // the new copy sits between A and B
});

it('yy then P pastes the copy above the cursor', async () => {
	const server = stand();
	await bootLines(server); // cursor on A

	await press('y');
	await press('y');
	await press('P');

	await until(() => expect(rows()).toBe(3));
	const order = reorderOf(server.requests).json.order;
	expect(order).toHaveLength(3);
	expect(order[1]).toBe('A');
	expect(order[2]).toBe('B');
	expect(['A', 'B']).not.toContain(order[0]); // the new copy sits above A
});
