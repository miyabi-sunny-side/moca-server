// Coverage item 15: vim keys on the 辞書 tab — the cursor, dd, o, a / i, Space preview and /
// search.
import { expect, it } from 'vitest';

import { all, click, fill, open, press, screen, the, until } from '../testing/page';
import { dictionaryEntry, fakeServer, silentWav, type Options } from '../testing/server';

const entries = () => [
	dictionaryEntry('API', 'エーピーアイ', { id: 'api' }),
	dictionaryEntry('GPU', 'ジーピーユー', { id: 'gpu' }),
	dictionaryEntry('URL', 'ユーアールエル', { id: 'url' })
];

/** Opens the page on the 辞書 tab and waits for its rows. */
async function bootDictionary(options: Options = {}) {
	const server = fakeServer({ dictionary: entries(), ...options });
	await open(server, '/dict');
	await until(() => expect(rows()).toHaveLength(options.dictionary?.length ?? 3));
	return server;
}

const rows = () => all('tbody tr');
const focused = () => the('tbody tr.focused');
const focusedColumn = () => the('td.cell-focused', focused()).dataset.column;
const search = () => screen.getByLabelText<HTMLInputElement>('辞書を検索');

it('j/k and h/l move the visible dictionary cursor with boundary guards', async () => {
	await bootDictionary();

	expect(focused().textContent).toContain('API');
	expect(focusedColumn()).toBe('surface');
	await press('k');
	expect(focused().textContent).toContain('API');
	await press('j');
	expect(focused().textContent).toContain('GPU');
	await press('l');
	expect(focusedColumn()).toBe('reading');
	await press('h');
	expect(focusedColumn()).toBe('surface');
});

it('dd deletes without a dialog and follows the filtered result cursor', async () => {
	const server = await bootDictionary();
	await press('/');
	await fill(search(), 'P'); // API + GPU, excluding URL
	expect(rows()).toHaveLength(2);
	await click(focused()); // leave the filter shown and go back to the vim keys

	await press('d');
	await press('d');

	expect(screen.queryByRole('dialog')).toBeNull();
	await until(() => expect(rows()).toHaveLength(1));
	expect(focused().textContent).toContain('GPU');
	expect(server.requests.some((r) => r.method === 'DELETE' && r.path === '/api/dictionary/api')).toBe(true);
});

it('o opens an add modal, upserts, sorts, and reveals the saved row', async () => {
	const server = await bootDictionary();
	await press('/');
	await fill(search(), 'GPU');
	await press('Escape', search());
	await press('o');

	expect(screen.getByRole('dialog').textContent).toContain('辞書項目を追加');
	await fill(screen.getByRole('textbox', { name: '表記' }), 'CPU');
	await fill(screen.getByRole('textbox', { name: '読み' }), 'シーピーユー');
	await click(screen.getByRole('button', { name: '追加' }));

	await until(() => expect(screen.queryByRole('dialog')).toBeNull());
	await until(() => expect(rows()).toHaveLength(4)); // the filter is cleared: CPU did not match GPU
	expect(focused().textContent).toContain('CPU');
	expect(rows()[1].textContent).toContain('CPU');
	expect(
		server.requests.some((r) => r.method === 'POST' && r.path === '/api/dictionary' && r.json?.surface === 'CPU')
	).toBe(true);

	await press('o');
	await fill(screen.getByRole('textbox', { name: '表記' }), 'GPU');
	await fill(screen.getByRole('textbox', { name: '読み' }), 'グラフィックス');
	await click(screen.getByRole('button', { name: '追加' }));
	await until(() => expect(focused().textContent).toContain('グラフィックス'));
	expect(rows()).toHaveLength(4);
});

it('a/i edit the focused cell with the requested caret and keep the row id', async () => {
	const server = await bootDictionary();
	await press('a');
	let input = screen.getByRole<HTMLInputElement>('textbox', { name: '表記を編集' });
	expect(document.activeElement).toBe(input);
	expect([input.selectionStart, input.selectionEnd]).toEqual([input.value.length, input.value.length]);
	await fill(input, 'ZAPI');
	await press('Enter', input);
	await until(() => expect(focused().textContent).toContain('ZAPI'));

	await press('l');
	await press('i');
	input = screen.getByRole<HTMLInputElement>('textbox', { name: '読みを編集' });
	expect(document.activeElement).toBe(input);
	expect([input.selectionStart, input.selectionEnd]).toEqual([0, 0]);
	await fill(input, 'ゼットエーピーアイ');
	await press('Enter', input);
	await until(() => expect(focused().textContent).toContain('ゼットエーピーアイ'));

	const patches = server.requests.filter((r) => r.method === 'PATCH' && r.path === '/api/dictionary/api');
	expect(patches.map((r) => r.json)).toEqual([
		{ surface: 'ZAPI', reading: 'エーピーアイ' },
		{ surface: 'ZAPI', reading: 'ゼットエーピーアイ' }
	]);
});

it('Space previews the focused reading and / performs fuzzy subsequence search', async () => {
	const server = await bootDictionary({ sayAudio: silentWav() });
	await press(' ');
	await until(() => the('.icon-btn.active', focused()));
	await until(() => expect(server.requests.some((r) => r.path === '/say' && r.method === 'GET')).toBe(true));
	await press(' ');
	expect(all('.icon-btn.active', focused())).toHaveLength(0);

	await press('/');
	expect(document.activeElement).toBe(search());
	await fill(search(), 'GP'); // a match that is not contiguous: GPU
	expect(rows()).toHaveLength(1);
	expect(focused().textContent).toContain('GPU');
	await press('Escape', search());
	expect(screen.queryByLabelText('辞書を検索')).toBeNull();
	expect(rows()).toHaveLength(3);
});

it('a conflicting surface edit keeps the attempted value open for correction', async () => {
	await bootDictionary();
	await press('a');
	await fill(screen.getByRole('textbox', { name: '表記を編集' }), 'GPU');
	await press('Enter', screen.getByRole('textbox', { name: '表記を編集' }));

	await until(() => expect(the('.toast.danger').textContent).toContain('surface already exists'));
	expect(screen.getByRole<HTMLInputElement>('textbox', { name: '表記を編集' }).value).toBe('GPU');
	expect(focused().textContent).toContain('API');
});

it('o and / remain available for an empty dictionary', async () => {
	await bootDictionary({ dictionary: [] });
	await press('/');
	expect(document.activeElement).toBe(search());
	await press('Escape', search());
	await press('o');
	expect(screen.getByRole('dialog').textContent).toContain('辞書項目を追加');
});
