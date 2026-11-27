// Coverage item 8: m. アナ→演技 runs /analyze inline; 演技→アナ is destructive and goes
// through a ConfirmModal.
import { expect, it } from 'vitest';

import { bootLines, press, screen, texts, until } from '../testing/page';
import { fakeServer, line, project } from '../testing/server';

it('m on an アナ line runs /analyze and flips the badge to 演技', async () => {
	const server = fakeServer({ projects: [project('企画A', [line('announcer', 'アナ行', { id: 'a1' })])] });
	await bootLines(server);

	await press('m');

	await until(() => expect(texts('.detail-pane .row .badge')).toEqual(['演技']));
	expect(server.requests.some((r) => r.path === '/analyze')).toBe(true);
});

it('m on a 演技 line opens the ConfirmModal and does not analyze', async () => {
	const server = fakeServer({
		projects: [project('企画A', [line('acting', '演技行', { id: 'x', script: [{ happy: 1 }] })])]
	});
	await bootLines(server);

	await press('m');

	expect(screen.getByRole('dialog').textContent).toContain('演技を解除');
	expect(server.requests.some((r) => r.path === '/analyze')).toBe(false);
});
