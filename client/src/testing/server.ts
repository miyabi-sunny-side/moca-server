// The stand-in for moca-server: what the page asks of /api, /analyze, /say and /work/talk is
// answered from a store in the test, so neither the Rust server nor VOICEPEAK is touched.
//
// The store is stateful on purpose: the vim paste/delete flows in App.svelte run
// POST/DELETE/PUT and then read the project again, and where the cursor goes after them
// depends on that read seeing what was changed.

let idSeq = 0;
const nextId = (prefix: string) => `${prefix}_${++idSeq}`;

type Id = string | number;
export type Line = {
	id: Id;
	mode: string;
	text: string;
	script: unknown;
	reading: Reading | null;
};
export type Project = {
	id: Id;
	name: string;
	created_at: string;
	updated_at: string;
	lines: Line[];
};
type Word = { surface: string; expected: string; heard: string; action: string };
type Segment = {
	text: string;
	status: string;
	expected: string;
	heard: string;
	spoken: string | null;
	words: Word[];
	error: null;
};
export type Reading = {
	status: string;
	checked_at: string;
	secs: number;
	segments: Segment[];
};
export type Entry = { id: Id; surface: string; reading: string; created_at: string };
export type Request = {
	method: string;
	path: string;
	json: any;
	text: string | null;
	query: Record<string, string>;
};

/** A WAV of `seconds` of silence (8kHz mono 16-bit PCM): audio the page can play for that long. */
export function silentWav(seconds = 3): Uint8Array {
	const sampleRate = 8000;
	const dataSize = sampleRate * seconds * 2;
	const bytes = new Uint8Array(44 + dataSize);
	const view = new DataView(bytes.buffer);
	const ascii = (at: number, text: string) =>
		[...text].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
	ascii(0, 'RIFF');
	view.setUint32(4, 36 + dataSize, true);
	ascii(8, 'WAVE');
	ascii(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, 1, true); // mono
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true); // byte rate
	view.setUint16(32, 2, true); // block align
	view.setUint16(34, 16, true); // bits per sample
	ascii(36, 'data');
	view.setUint32(40, dataSize, true);
	return bytes;
}

/** How long the WAV in `bytes` plays, in seconds; null for what is no WAV (nothing plays). */
export function wavSeconds(bytes: Uint8Array): number | null {
	if (bytes.length < 44 || String.fromCharCode(...bytes.slice(0, 4)) !== 'RIFF') return null;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	return view.getUint32(40, true) / view.getUint32(28, true);
}

/** A line in the shape the server gives. */
export function line(
	mode: string,
	text: string,
	{ id, script = null, reading = null }: { id?: Id; script?: unknown; reading?: Reading | null } = {}
): Line {
	return { id: id ?? nextId('l'), mode, text, script, reading };
}

/** A stored reading check of a one-sentence line; `words` are the words read differently. */
export function reading(
	status: string,
	text: string,
	{
		expected,
		heard,
		spoken = null,
		words = []
	}: { expected?: string; heard?: string; spoken?: string | null; words?: Word[] } = {}
): Reading {
	return {
		status,
		checked_at: '2026-01-01T00:00:00.000Z',
		secs: 6.2,
		segments: [
			{
				text,
				status,
				expected: expected ?? text,
				heard: heard ?? expected ?? text,
				spoken,
				words,
				error: null
			}
		]
	};
}

/** A project; the order of `lines` is their order in it. */
export function project(name: string, lines: Line[] = [], { id }: { id?: Id } = {}): Project {
	return {
		id: id ?? nextId('p'),
		name,
		created_at: '2026-01-01T00:00:00Z',
		updated_at: '2026-01-01T00:00:00Z',
		lines
	};
}

/** An entry of the reading dictionary. */
export function dictionaryEntry(surface: string, reading: string, { id }: { id?: Id } = {}): Entry {
	return { id: id ?? nextId('d'), surface, reading, created_at: '2026-01-01T00:00:00Z' };
}

const listed = (p: Project) => ({
	id: p.id,
	name: p.name,
	created_at: p.created_at,
	updated_at: p.updated_at,
	lineCount: p.lines.length
});

const detailed = (p: Project) => ({
	id: p.id,
	name: p.name,
	created_at: p.created_at,
	updated_at: p.updated_at,
	lines: p.lines.map((l, i) => ({ ...l, project_id: p.id, position: i, reading: l.reading ?? null }))
});

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const events = (body: string) =>
	new Response(body, { headers: { 'content-type': 'text/event-stream' } });

export type Options = {
	projects?: Project[];
	dictionary?: Entry[];
	/** The script /analyze answers. */
	analyzeResult?: unknown;
	/** What /say answers as audio/wav; without it /say answers no audio, which plays not at all. */
	sayAudio?: Uint8Array | null;
	/** The script POST /work/talk answers; without it the route answers 502. */
	workTalkResult?: unknown;
	/**
	 * What POST …/reading/check does: `{ refuse: 'message' }` answers 502; otherwise a map of
	 * line id to a reading (see reading()) or `{ failed: 'reason' }`. Lines not in the map are
	 * told as already checked.
	 */
	readingCheck?: Record<string, any>;
};

export type Server = ReturnType<typeof fakeServer>;

/**
 * The stand-in. `store.projects` is what the server holds (a test can read it back), and
 * `requests` every call the page made of it, in order.
 */
export function fakeServer({
	projects = [],
	dictionary = [],
	analyzeResult = [{ happy: 0 }],
	sayAudio = null,
	workTalkResult = null,
	readingCheck = {}
}: Options = {}) {
	const store = { projects, dictionary };
	const requests: Request[] = [];
	const find = (id: string) => store.projects.find((p) => String(p.id) === id)!;
	const findLine = (id: string) => {
		for (const p of store.projects) {
			const l = p.lines.find((x) => String(x.id) === id);
			if (l) return { p, l };
		}
		throw new Error(`no line ${id}`);
	};

	function answer(method: string, path: string, body: any): Response {
		if (path.startsWith('/say')) {
			return sayAudio
				? new Response(sayAudio, { headers: { 'content-type': 'audio/wav' } })
				: new Response('', { headers: { 'content-type': 'audio/mpeg' } });
		}
		if (path === '/analyze') return json(analyzeResult);
		if (path === '/work/talk') {
			return workTalkResult
				? json(workTalkResult)
				: new Response('no backend', { status: 502, headers: { 'content-type': 'text/plain' } });
		}

		if (path === '/api/dictionary' && method === 'GET') {
			return json([...store.dictionary].sort((a, b) => a.surface.localeCompare(b.surface)));
		}
		if (path === '/api/dictionary' && method === 'POST') {
			let entry = store.dictionary.find((x) => x.surface === body?.surface);
			if (entry) entry.reading = body?.reading ?? '';
			else {
				entry = dictionaryEntry(body?.surface ?? '', body?.reading ?? '');
				store.dictionary.push(entry);
			}
			return json(entry, 201);
		}
		let m = path.match(/^\/api\/dictionary\/([^/]+)$/);
		if (m) {
			const id = m[1];
			const entry = store.dictionary.find((x) => String(x.id) === id);
			if (method === 'PATCH') {
				if (!entry) return json({ error: 'not found' }, 404);
				if (store.dictionary.some((x) => x.id !== entry.id && x.surface === body?.surface)) {
					return json({ error: 'surface already exists' }, 409);
				}
				Object.assign(entry, body);
				return json(entry);
			}
			if (method === 'DELETE') {
				store.dictionary = store.dictionary.filter((x) => String(x.id) !== id);
				return json({ ok: true });
			}
		}

		if (path === '/api/projects' && method === 'GET') return json(store.projects.map(listed));
		if (path === '/api/projects' && method === 'POST') {
			const p = project(body?.name ?? '', []);
			store.projects.push(p);
			return json(detailed(p));
		}

		// the check streams one event per line, then `complete`
		m = path.match(/^\/api\/projects\/([^/]+)\/reading\/check$/);
		if (m && method === 'POST') {
			if (readingCheck.refuse) return json({ error: readingCheck.refuse }, 502);
			const p = find(m[1]);
			const each = p.lines.map((l, i) => {
				const result = readingCheck[String(l.id)];
				let status = 'skipped';
				if (result?.failed) status = 'failed';
				else if (result) {
					status = 'checked';
					l.reading = result;
				}
				const data = {
					index: i + 1,
					total: p.lines.length,
					status,
					error: result?.failed ?? null,
					line: { ...l, project_id: p.id, position: i }
				};
				return `data: ${JSON.stringify(data)}\n\n`;
			});
			const done = `event: complete\ndata: ${JSON.stringify({ total: p.lines.length })}\n\n`;
			return events(each.join('') + done);
		}

		m = path.match(/^\/api\/lines\/([^/]+)\/reading\/dismiss$/);
		if (m && method === 'POST') {
			const hit = findLine(m[1]);
			for (const seg of hit.l.reading!.segments) {
				if (seg.spoken) {
					seg.spoken = null;
					seg.status = 'dismissed';
				}
			}
			hit.l.reading!.status = 'dismissed';
			return json({ ...hit.l, project_id: hit.p.id });
		}

		m = path.match(/^\/api\/projects\/([^/]+)\/lines\/order$/);
		if (m && method === 'PUT') {
			const p = find(m[1]);
			const order: Id[] = body?.order ?? [];
			p.lines.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
			return json({ ok: true });
		}

		// a new line goes at the end
		m = path.match(/^\/api\/projects\/([^/]+)\/lines$/);
		if (m && method === 'POST') {
			const p = find(m[1]);
			const l = line(body.mode, body.text, { script: body.script ?? null });
			p.lines.push(l);
			return json({ ...l, project_id: p.id, position: p.lines.length - 1 });
		}

		m = path.match(/^\/api\/projects\/([^/]+)$/);
		if (m) {
			const id = m[1];
			const p = find(id);
			if (method === 'GET') return json(detailed(p));
			if (method === 'PATCH') {
				if (body?.name != null) p.name = body.name;
				return json(detailed(p));
			}
			if (method === 'DELETE') {
				store.projects = store.projects.filter((x) => String(x.id) !== id);
				return json({ ok: true });
			}
		}

		// a copy goes below its line
		m = path.match(/^\/api\/lines\/([^/]+)\/duplicate$/);
		if (m && method === 'POST') {
			const hit = findLine(m[1]);
			const copy = line(hit.l.mode, hit.l.text, { script: hit.l.script });
			const at = hit.p.lines.indexOf(hit.l) + 1;
			hit.p.lines.splice(at, 0, copy);
			return json({ ...copy, project_id: hit.p.id, position: at });
		}

		m = path.match(/^\/api\/lines\/([^/]+)$/);
		if (m) {
			const id = m[1];
			const hit = findLine(id);
			if (method === 'PATCH') {
				Object.assign(hit.l, body);
				return json({ ...hit.l, project_id: hit.p.id });
			}
			if (method === 'DELETE') {
				hit.p.lines = hit.p.lines.filter((x) => String(x.id) !== id);
				return json({ ok: true });
			}
		}

		// anything else answers an empty list, so the page still starts
		return json([]);
	}

	/** What the page's `fetch` reaches. */
	async function fetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
		const url = new URL(String(input), location.href);
		const method = (init.method ?? 'GET').toUpperCase();
		const text = typeof init.body === 'string' ? init.body : null;
		let body = null;
		try {
			body = text ? JSON.parse(text) : null;
		} catch {
			body = null; // /analyze is sent plain text
		}
		requests.push({
			method,
			path: url.pathname,
			json: body,
			text,
			query: Object.fromEntries(url.searchParams)
		});
		return answer(method, url.pathname, body);
	}

	return { store, requests, fetch };
}
