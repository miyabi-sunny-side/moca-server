// The page in jsdom, on the stand-in for the server (server.ts). Each open loads the page
// afresh, as a browser does: its modules are evaluated anew, so nothing a test did before
// (the player, the timer, the tab) is left in them. Keys and clicks are fired at the page as
// the browser fires them, and what the browser itself would do with them (submit a form on
// Enter, move the focus on a click) the helpers do.
import { screen, within } from '@testing-library/svelte';
import { afterEach, expect, vi } from 'vitest';

import { wavSeconds, type Server } from './server';

export { screen, within };

type Library = typeof import('@testing-library/svelte');
/** The testing library of the page now open, sharing its modules (and so its Svelte). */
let library: Library | null = null;
let server: Server | null = null;

/** What the browser does with `new EventSource(url)`, opened, failed and told by the test. */
class FakeEventSource {
	static instances: FakeEventSource[] = [];
	url: string;
	closed = false;
	onopen: ((event: Event) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;

	constructor(url: string) {
		this.url = url;
		FakeEventSource.instances.push(this);
	}
	close() {
		this.closed = true;
	}
	open() {
		this.onopen?.(new Event('open'));
	}
	fail() {
		this.onerror?.(new Event('error'));
	}
	message(data: string) {
		this.onmessage?.({ data });
	}
}

/** The streams the page opened, in order. */
export const eventSources = () => FakeEventSource.instances;

/** Each start of a sound: its source and its volume then. */
let plays: { src: string; volume: number }[] = [];
export const played = () => plays;

/** Sets `name` of `element` to `value`, where jsdom keeps it unchangeable. */
function own(element: Element, name: string, value: unknown) {
	Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

/** The play of each element: a new load or a pause ends the one before. */
const loads = new WeakMap<HTMLMediaElement, number>();
let loaded = 0;

/** How long the source of a sound plays: what the server or a blob holds, read as a WAV. */
async function seconds(src: string): Promise<number | null> {
	if (src === '' || src === location.href) return null;
	const blob = src.startsWith('blob:') ? blobs.get(src) : await (await server!.fetch(src)).blob();
	return blob && blob.size > 0 ? wavSeconds(new Uint8Array(await blob.arrayBuffer())) : null;
}

/**
 * jsdom loads and plays no sound. The stand-in loads the source from the server (or the
 * blob), and plays a WAV for as long as it lasts; anything else fails to play, as a browser
 * fails on an empty answer.
 */
function playSounds() {
	HTMLMediaElement.prototype.play = async function (this: HTMLMediaElement) {
		const mine = ++loaded;
		loads.set(this, mine);
		plays.push({ src: this.getAttribute('src') ?? '', volume: this.volume });
		own(this, 'paused', false);
		this.dispatchEvent(new Event('play'));
		const length = await seconds(this.src);
		if (loads.get(this) !== mine) {
			throw new DOMException('The play() request was interrupted', 'AbortError');
		}
		if (length == null) {
			own(this, 'paused', true);
			this.dispatchEvent(new Event('error'));
			throw new DOMException('Failed to load because no supported source was found', 'NotSupportedError');
		}
		this.dispatchEvent(new Event('playing'));
		setTimeout(() => {
			if (loads.get(this) !== mine) return;
			own(this, 'paused', true);
			this.dispatchEvent(new Event('ended'));
		}, length * 1000);
	};
	HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
		loads.set(this, ++loaded);
		own(this, 'paused', true);
	};
	HTMLMediaElement.prototype.load = function (this: HTMLMediaElement) {
		loads.set(this, ++loaded);
		own(this, 'paused', true);
	};
}

/** The blobs the page made URLs of, as a browser keeps them. */
const blobs = new Map<string, Blob>();
let urls = 0;

/** Loads the page at `path` on `stand-in`, afresh. */
export async function open(stand: Server, path = '/') {
	history.replaceState({}, '', path);
	server = stand;
	vi.stubGlobal('fetch', stand.fetch);
	FakeEventSource.instances = [];
	vi.stubGlobal('EventSource', FakeEventSource);
	plays = [];
	playSounds();
	URL.createObjectURL = (blob: Blob) => {
		const url = `blob:moca/${(urls += 1)}`;
		blobs.set(url, blob as Blob);
		return url;
	};
	URL.revokeObjectURL = (url: string) => {
		blobs.delete(url);
	};
	await reload();
}

/** Loads the page again at the address it is at, as a reload or a link to it does. */
export async function reload() {
	library?.cleanup();
	vi.resetModules();
	library = await import('@testing-library/svelte');
	const { default: App } = await import('../App.svelte');
	library.render(App);
}

afterEach(() => {
	library?.cleanup();
	library = null;
	server = null;
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	localStorage.clear();
});

/** Waits until `check` passes, as the page answers in its own time. */
export const until = (check: () => void) => vi.waitFor(check, { timeout: 2000, interval: 10 });

/** Whether `element` takes the focus when it is pressed. */
const focusable = (element: Element) =>
	element.matches('button, input, select, textarea, summary, a[href], [tabindex]');

/**
 * Presses `key` where the focus is (or on `target`, focused first): the page is told of it,
 * and unless it keeps the browser from it, Enter in a field submits its form and Enter on a
 * button presses it.
 */
export async function press(key: string, target?: HTMLElement) {
	target?.focus();
	const at = (document.activeElement ?? document.body) as HTMLElement;
	if (!(await library!.fireEvent.keyDown(at, { key }))) return;
	if (key === 'Enter' && at instanceof HTMLInputElement && at.form) {
		// as the browser submits it: not while its submit button is disabled
		const submit = at.form.querySelector<HTMLButtonElement>('button[type="submit"]');
		if (!submit?.disabled) at.form.requestSubmit();
		await library!.act();
	} else if ((key === 'Enter' || key === ' ') && at instanceof HTMLButtonElement) {
		await library!.fireEvent.click(at);
	}
}

/**
 * Clicks `element` as the mouse does: what it is in that takes the focus takes it (or the
 * focus leaves where it was), and then it is clicked, unless it is disabled.
 */
export async function click(element: HTMLElement) {
	let holder: Element | null = element;
	while (holder && !focusable(holder)) holder = holder.parentElement;
	if (holder) (holder as HTMLElement).focus();
	else (document.activeElement as HTMLElement | null)?.blur();
	if (element.closest(':disabled')) return;
	await library!.fireEvent.click(element);
}

/** Writes `text` in `field`, as typing it does. */
export async function fill(field: HTMLElement, text: string) {
	field.focus();
	(field as HTMLInputElement).value = text;
	await library!.fireEvent.input(field);
}

/** Chooses `value` in `select`, as picking it from the list does. */
export async function choose(select: HTMLElement, value: string) {
	select.focus();
	(select as HTMLSelectElement).value = value;
	await library!.fireEvent.change(select);
}

/** Opens the first project with Enter and moves into its 台本 column with `l`. */
export async function openFirstProjectLines() {
	await until(() => expect(document.querySelector('.list-pane .card.focused')).not.toBeNull());
	await press('Enter');
	await until(() => expect(document.querySelector('.detail-pane .row')).not.toBeNull());
	await press('l');
	await until(() => expect(document.querySelector('.detail-pane .row.focused')).not.toBeNull());
}

/** Loads the page on `stand` and puts the cursor on the first 台本 row. */
export async function bootLines(stand: Server) {
	await open(stand);
	await openFirstProjectLines();
}

/** The one element `selector` finds, or the test fails. */
export function the(selector: string, root: ParentNode = document): HTMLElement {
	const found = root.querySelectorAll<HTMLElement>(selector);
	expect(found, selector).toHaveLength(1);
	return found[0];
}

/** Every element `selector` finds. */
export const all = (selector: string, root: ParentNode = document) => [
	...root.querySelectorAll<HTMLElement>(selector)
];

/** The texts of what `selector` finds, trimmed. */
export const texts = (selector: string, root: ParentNode = document) =>
	all(selector, root).map((one) => one.textContent?.trim());
