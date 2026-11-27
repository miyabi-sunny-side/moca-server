// Coverage item 14: the 作業 tab. The pomodoro keeps its deadline as Date.now()+ms
// (timer.svelte.js), so the page's clock drives whole phases. The milestone voice speaks by
// POSTing a script JSON to /say through its own audio (voice.svelte.js), which the requests
// show without a sound. There is no count of sets: work → break → 「どうする?」(askNext), and
// the timer waits for the user to start another set or end the session.
import { expect, it, vi } from 'vitest';

import { workLines } from '../lib/work/lines.js';
import { choose, click, open, played, press, reload, screen, the, until } from '../testing/page';
import { fakeServer, type Server } from '../testing/server';

/** The texts of a pool of questions (each entry is {eye, script}). */
const poolTexts = (category: string) =>
	(workLines as Record<string, { script: { text: string }[] }[]>)[category].map((e) => e.script[0].text);

const spoken = (server: Server) => server.requests.filter((r) => r.path === '/say' && Array.isArray(r.json));
const said = (server: Server) => spoken(server).length;
const talks = (server: Server) => server.requests.filter((r) => r.path === '/work/talk');
const phase = () => the('.panel[data-phase]').dataset.phase;

/** Lets `ms` go by with the page awake: every timer runs as often as it falls due. */
const elapse = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/**
 * Closes the lid for `ms` and opens it again: nothing runs meanwhile, the clock has jumped on
 * waking, and the page's next tick (within the second) sees how far.
 */
async function sleep(ms: number) {
	vi.setSystemTime(Date.now() + ms);
	await elapse(1_000);
}

/** Opens the page on the 作業 tab. */
async function workTab(server: Server) {
	await open(server);
	await click(screen.getByRole('button', { name: '作業' }));
}

/** Opens the page on the 作業 tab and starts a set. */
async function started(server: Server) {
	await workTab(server);
	await click(screen.getByRole('button', { name: '開始' }));
}

/**
 * The break begins with 「そこまで」, and five seconds after it has been played, 「疲れた」.
 * The wait is set once the first has been played, in the page's own time: the clock is moved
 * a second at a time until it is on it.
 */
async function breakBegins(server: Server) {
	await until(() => expect(said(server)).toBe(2)); // そこまで
	await until(async () => {
		await elapse(1_000);
		expect(said(server)).toBe(3); // eyes closed: 「うぅ、疲れたぁ……」
	});
}

it('作業タブに切り替わりタイマー盤が出る。vimショートカットは無反応', async () => {
	await open(fakeServer({ projects: [] }));
	await click(screen.getByRole('button', { name: '作業' }));
	expect(phase()).toBe('idle');
	expect(the('.time').textContent).toBe('25:00'); // 既定の作業 25 分

	await press('n'); // not the 台本 tab: ignored
	expect(the('.megaphone').getAttribute('aria-pressed')).toBe('false');
});

it('タブは URL と同期し、リロードや直リンクでも保たれる', async () => {
	await open(fakeServer({ projects: [] }));

	await click(screen.getByRole('button', { name: '作業' }));
	expect(location.pathname).toBe('/work');

	await reload(); // Ctrl+R 相当。以前はここで台本タブに戻っていた
	the('.panel[data-phase]');

	history.pushState({}, '', '/dict'); // 直リンクも通る
	await reload();
	screen.getByRole('button', { name: /項目を追加/ });

	history.back(); // popstate で作業タブへ戻る
	await until(() => the('.panel[data-phase]'));
});

it('作業→休憩→「どうする?」で止まり、もう1セットはユーザーが決める', async () => {
	// 14:30 開始 -> 問いかけは 15:00 ごろ = 汎用プールの時間帯 (昼/夕/夜のどれでもない)
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-01-01T14:30:00'));
	const server = fakeServer({ projects: [] });
	await started(server);

	expect(phase()).toBe('work');
	await until(() => expect(said(server)).toBe(1)); // start の節目

	await sleep(25 * 60_000 + 1_500); // 作業フェーズ満了
	await until(() => expect(phase()).toBe('break'));
	await breakBegins(server);

	await sleep(5 * 60_000); // 休憩満了 -> 問いかけて待つ
	await until(() => expect(phase()).toBe('idle'));
	expect(the('.phase-label').textContent).toBe('どうする?');
	await until(() => expect(said(server)).toBe(4)); // askNext の問いかけ
	expect(poolTexts('askGeneric')).toContain(spoken(server).at(-1)!.json[0].text);

	await click(screen.getByRole('button', { name: 'もう1セット' })); // 続きはユーザーの意思
	expect(phase()).toBe('work');
	await until(() => expect(said(server)).toBe(5)); // start
});

// 問いかけの時間帯分岐: お昼前 (11時台) / お昼過ぎ (12時台) / 夜 (21-4)。判定は開始 30 分後 (休憩明け) の時刻。
for (const [time, pool] of [
	['2026-01-01T11:10:00', 'askLunch'],
	['2026-01-01T11:40:00', 'askLunchLate'],
	['2026-01-01T21:30:00', 'askNight']
]) {
	it(`休憩明けの問いかけは時間帯で変わる (${pool})`, async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(time));
		const server = fakeServer({ projects: [] });
		await started(server);
		await until(() => expect(said(server)).toBe(1));

		await sleep(25 * 60_000 + 1_500);
		await breakBegins(server);
		await sleep(5 * 60_000);
		await until(() => expect(said(server)).toBe(4)); // 問いかけ
		expect(poolTexts(pool)).toContain(spoken(server).at(-1)!.json[0].text);
	});
}

it('セッション中に終了を押すとおつかれさまを言って待機に戻る', async () => {
	vi.useFakeTimers();
	const server = fakeServer({ projects: [] });
	await started(server);
	await until(() => expect(said(server)).toBe(1));

	await click(screen.getByRole('button', { name: '終了' }));
	expect(phase()).toBe('idle');
	await until(() => expect(said(server)).toBe(2)); // end のおつかれさま
});

it('一時停止で残り時間が保持され、再開後に期限が引き直される', async () => {
	vi.useFakeTimers();
	await started(fakeServer({ projects: [] }));
	await elapse(5 * 60_000); // 5 分経過 -> 残り 20:00

	await click(screen.getByRole('button', { name: '一時停止' }));
	await elapse(60 * 60_000); // 停止中に 1 時間進めても
	expect(the('.time').textContent).toBe('20:00'); // 残りは減らない

	await click(screen.getByRole('button', { name: '再開' }));
	await elapse(20 * 60_000 + 1_500); // 残りを使い切ると遷移する
	expect(phase()).toBe('break');
});

it('複数フェーズをまたぐ長いスリープでは節目を溜め撃ちせず resync 1 回に潰す', async () => {
	vi.useFakeTimers();
	const server = fakeServer({ projects: [] });
	await started(server);
	await until(() => expect(said(server)).toBe(1)); // start の 1 回

	// 作業25分+休憩5分を一気に跳び越す (breakStart と askNext の 2 遷移分)。起きた後の tick が
	// 1 度だけ走り、catch-up ループが 2 遷移をまとめて消化する。最終状態が「どうする?」なので、
	// 溜まった遷移は resync ではなく askNext に潰れ、UI と音声が一致する (問いかけがおかえり+意思確認を兼ねる)。
	await sleep(31 * 60_000);
	await until(() => expect(phase()).toBe('idle'));
	expect(the('.phase-label').textContent).toBe('どうする?');
	await until(() => expect(said(server)).toBe(2));
	const askAll = ['askGeneric', 'askLunch', 'askDinner', 'askNight'].flatMap(poolTexts);
	expect(askAll).toContain(spoken(server).at(-1)!.json[0].text); // resume ではなく問いかけ
});

it('作業中チャッター: 1〜1.5分のどこかで独り言が小声(音量0.45)で入る', async () => {
	vi.useFakeTimers();
	const server = fakeServer({ projects: [] });
	await started(server);
	await until(() => expect(said(server)).toBe(1)); // start の節目

	// チャッターの予約は最長 1.5 分。2 分ならフェーズ境界 (25 分) を跨がずに少なくとも 1 回は発火している。
	await elapse(2 * 60_000);
	await until(() => expect(said(server)).toBeGreaterThanOrEqual(2));
	// 節目 (start) は等倍、チャッターは 0.45 で再生される。
	await until(() => expect(played().map((one) => one.volume)).toEqual(expect.arrayContaining([1, 0.45])));
});

it('おしゃべり「なし」なら作業中に独り言は入らない', async () => {
	vi.useFakeTimers();
	const server = fakeServer({ projects: [] });
	await workTab(server);
	await choose(the('.settings select'), 'off');
	await click(screen.getByRole('button', { name: '開始' }));
	await until(() => expect(said(server)).toBe(1)); // start の節目

	await elapse(5 * 60_000);
	expect(said(server)).toBe(1); // チャッターは増えない
});

it('LLM 生成: script がそのまま /say に流れる', async () => {
	vi.spyOn(Math, 'random').mockReturnValue(0); // LLM 経路 (確率 25%) を強制する
	const generated = [{ text: '生成セリフです', emotion: { honwaka: 15 } }];
	const server = fakeServer({ projects: [], workTalkResult: generated });
	await started(server);

	await until(() => expect(talks(server)).toHaveLength(1));
	expect(talks(server)[0].json.kind).toBe('milestone');
	await until(() => expect(spoken(server)[0]?.json).toEqual(generated));
});

it('LLM 生成: /work/talk が 502 なら固定セリフにフォールバックする', async () => {
	vi.spyOn(Math, 'random').mockReturnValue(0); // LLM 経路を強制 (偽物の既定応答は 502)
	const server = fakeServer({ projects: [] });
	await started(server);

	await until(() => expect(talks(server)).toHaveLength(1));
	// フォールバック: lines.js の start カテゴリ先頭 (random=0) が /say に流れる
	await until(() => expect(spoken(server)[0]?.json?.[0]?.text).toBe('んじゃ、始めよっか。'));
});
