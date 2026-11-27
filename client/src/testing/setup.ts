// What every test of the client runs in: jsdom, with the few Web APIs the page calls that
// jsdom lacks. They do as little as the page needs; the server, the streams and the sounds
// are stood in for by page.ts.

// The page is seen as the tests of the old suite saw it: with reduced motion, so the
// portrait of the work tab neither blinks nor moves its mouth on timers of its own.
window.matchMedia = (query: string) =>
	({
		matches: query.includes('prefers-reduced-motion: reduce'),
		media: query,
		onchange: null,
		addEventListener() {},
		removeEventListener() {},
		addListener() {},
		removeListener() {},
		dispatchEvent: () => false
	}) as MediaQueryList;

Element.prototype.scrollIntoView = () => {};

// Svelte's transitions run on the Web Animations of the element, which jsdom has not: each
// animation is over as soon as it is told what to do when it is.
Element.prototype.animate = function () {
	let finish: (() => void) | null = null;
	return {
		currentTime: 0,
		playState: 'finished',
		effect: null,
		cancel() {},
		get onfinish() {
			return finish;
		},
		set onfinish(done: (() => void) | null) {
			finish = done;
			queueMicrotask(() => {
				if (finish === done) done?.();
			});
		}
	} as unknown as Animation;
};
