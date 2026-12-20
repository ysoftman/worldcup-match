import goalUrl from "../sounds/goal.wav";
import bgmUrl from "../sounds/Raise That Flag.mp3";
import victoryUrl from "../sounds/victory.wav";
import whistleUrl from "../sounds/whistle.wav";

let ctx: AudioContext | null = null;
let muted = localStorage.getItem("soundMuted") === "true";

const buffers: Record<string, AudioBuffer | null> = {
	whistle: null,
	goal: null,
	victory: null,
};

function getCtx(): AudioContext {
	if (!ctx) ctx = new AudioContext();
	if (ctx.state === "suspended") ctx.resume();
	return ctx;
}

async function loadSound(
	key: string,
	url: string,
): Promise<AudioBuffer | null> {
	if (buffers[key]) return buffers[key];
	try {
		const c = getCtx();
		const res = await fetch(url);
		const arr = await res.arrayBuffer();
		buffers[key] = await c.decodeAudioData(arr);
		return buffers[key];
	} catch {
		return null;
	}
}

function playSoundFile(key: string, volume = 0.4) {
	if (muted) return;
	const buf = buffers[key];
	if (!buf) return;
	const c = getCtx();
	const src = c.createBufferSource();
	src.buffer = buf;
	const gain = c.createGain();
	gain.gain.value = volume;
	src.connect(gain).connect(c.destination);
	src.start(0);
}

// 앱 시작 시 사전 로드
loadSound("whistle", whistleUrl);
loadSound("goal", goalUrl);
loadSound("victory", victoryUrl);

export function isMuted(): boolean {
	return muted;
}

export function setMuted(v: boolean) {
	muted = v;
	localStorage.setItem("soundMuted", String(v));
}

export function playWhistle() {
	getCtx();
	playSoundFile("whistle", 0.35);
}

// 골 사운드 쿨다운: 동시에 여러 매치가 재생 요청해도 하나만 재생
let lastGoalTime = 0;
const GOAL_COOLDOWN = 400;

export function playGoal() {
	const now = Date.now();
	if (now - lastGoalTime < GOAL_COOLDOWN) return;
	lastGoalTime = now;
	getCtx();
	playSoundFile("goal", 0.25);
}

export function playVictory() {
	getCtx();
	playSoundFile("victory", 0.4);
}

// short two-tone chime played when a ball drains through the funnel —
// more upbeat than a whistle and quick enough that rapid drains don't
// stack into noise.
export function playDrain() {
	if (muted) return;
	const c = getCtx();
	const t0 = c.currentTime;
	const play = (freq: number, start: number, dur: number, peak: number) => {
		const osc = c.createOscillator();
		const gain = c.createGain();
		osc.type = "sine";
		osc.frequency.setValueAtTime(freq, t0 + start);
		gain.gain.setValueAtTime(0.0001, t0 + start);
		gain.gain.exponentialRampToValueAtTime(peak, t0 + start + 0.012);
		gain.gain.exponentialRampToValueAtTime(0.0005, t0 + start + dur);
		osc.connect(gain).connect(c.destination);
		osc.start(t0 + start);
		osc.stop(t0 + start + dur + 0.02);
		// free the graph once the scheduled stop fires — long sessions
		// would otherwise leak dozens of idle AudioNodes per round.
		osc.onended = () => {
			osc.disconnect();
			gain.disconnect();
		};
	};
	// A5 → E6 — a short, bright ascending "bling".
	play(880, 0, 0.12, 0.09);
	play(1318.5, 0.055, 0.14, 0.07);
}

// short, quiet "tock" for ball bounces. strength (0..1) shapes pitch and
// loudness. globally rate-limited so pile-up collisions don't buzz.
let lastBounceTime = 0;
const BOUNCE_COOLDOWN_MS = 28;

export function playBounce(strength: number) {
	if (muted) return;
	const now = performance.now();
	if (now - lastBounceTime < BOUNCE_COOLDOWN_MS) return;
	lastBounceTime = now;

	const s = Math.max(0, Math.min(1, strength));
	const c = getCtx();
	const osc = c.createOscillator();
	const gain = c.createGain();
	osc.type = "triangle";
	const base = 220 + s * 260; // 220-480 Hz
	const t0 = c.currentTime;
	osc.frequency.setValueAtTime(base, t0);
	osc.frequency.exponentialRampToValueAtTime(base * 0.55, t0 + 0.045);
	// very low overall — tops out around 0.045 even on the hardest hits.
	const peak = 0.012 + s * 0.033;
	gain.gain.setValueAtTime(peak, t0);
	gain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.05);
	osc.connect(gain).connect(c.destination);
	osc.start(t0);
	osc.stop(t0 + 0.06);
	osc.onended = () => {
		osc.disconnect();
		gain.disconnect();
	};
}

export function playClick() {
	if (muted) return;
	const c = getCtx();
	const osc = c.createOscillator();
	const gain = c.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(800, c.currentTime);
	gain.gain.setValueAtTime(0.06, c.currentTime);
	gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.06);
	osc.connect(gain).connect(c.destination);
	osc.start(c.currentTime);
	osc.stop(c.currentTime + 0.06);
	osc.onended = () => {
		osc.disconnect();
		gain.disconnect();
	};
}

// --- 조 추첨 효과음 (모두 합성, 기존 음소거 설정을 따른다) ---

// 소음 버퍼는 한 번 만들어 재사용한다
let noiseBuf: AudioBuffer | null = null;
function getNoise(c: AudioContext): AudioBuffer {
	if (noiseBuf) return noiseBuf;
	const len = Math.floor(c.sampleRate * 1.5);
	noiseBuf = c.createBuffer(1, len, c.sampleRate);
	const data = noiseBuf.getChannelData(0);
	for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
	return noiseBuf;
}

// 짧은 소음 한 조각 (필터 + 엔벨로프)
function noiseBurst(
	c: AudioContext,
	at: number,
	dur: number,
	peak: number,
	type: BiquadFilterType,
	freq: number,
	q = 1,
) {
	const src = c.createBufferSource();
	src.buffer = getNoise(c);
	const filter = c.createBiquadFilter();
	filter.type = type;
	filter.frequency.value = freq;
	filter.Q.value = q;
	const gain = c.createGain();
	gain.gain.setValueAtTime(0.0001, at);
	gain.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.01, dur / 3));
	gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	src.connect(filter).connect(gain).connect(c.destination);
	src.start(at, Math.random() * 0.5);
	src.stop(at + dur + 0.02);
	src.onended = () => {
		src.disconnect();
		filter.disconnect();
		gain.disconnect();
	};
}

function tone(
	c: AudioContext,
	at: number,
	freq: number,
	dur: number,
	peak: number,
	type: OscillatorType = "sine",
	endFreq?: number,
) {
	const osc = c.createOscillator();
	const gain = c.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, at);
	if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + dur);
	gain.gain.setValueAtTime(0.0001, at);
	gain.gain.exponentialRampToValueAtTime(peak, at + 0.01);
	gain.gain.exponentialRampToValueAtTime(0.0005, at + dur);
	osc.connect(gain).connect(c.destination);
	osc.start(at);
	osc.stop(at + dur + 0.02);
	osc.onended = () => {
		osc.disconnect();
		gain.disconnect();
	};
}

/** 그릇 속 플라스틱 공들이 부딪히며 섞이는 소리 (~0.6초) */
export function playBallShuffle() {
	if (muted) return;
	const c = getCtx();
	const t0 = c.currentTime;
	for (let i = 0; i < 9; i++) {
		const at = t0 + i * 0.06 + Math.random() * 0.03;
		noiseBurst(c, at, 0.035, 0.05, "bandpass", 2600 + Math.random() * 1800, 6);
		tone(c, at, 900 + Math.random() * 700, 0.04, 0.015, "triangle");
	}
}

/** 공을 비틀어 여는 '뽁' 소리 */
export function playBallOpen() {
	if (muted) return;
	const c = getCtx();
	const t0 = c.currentTime;
	noiseBurst(c, t0, 0.05, 0.08, "highpass", 1800);
	tone(c, t0, 520, 0.12, 0.12, "sine", 180);
}

/** 팀이 조에 들어갈 때: 밝은 화음 + 짧은 박수 */
export function playDrawPlaced() {
	if (muted) return;
	const c = getCtx();
	const t0 = c.currentTime;
	// C5 → E5 → G5
	tone(c, t0, 523.25, 0.22, 0.06);
	tone(c, t0 + 0.06, 659.25, 0.22, 0.05);
	tone(c, t0 + 0.12, 783.99, 0.3, 0.05);
	for (let i = 0; i < 14; i++) {
		const at = t0 + 0.05 + i * 0.045 + Math.random() * 0.03;
		noiseBurst(c, at, 0.03, 0.025 * (1 - i / 16), "bandpass", 1500, 0.8);
	}
}

// --- 배경음악 (BGM) ---
// SFX mute와는 독립적. HTMLAudioElement 싱글턴으로 loop 재생.
let bgmEl: HTMLAudioElement | null = null;
let bgmOn = localStorage.getItem("bgmOn") === "true";
let gestureListenerAttached = false;

function getBgmEl(): HTMLAudioElement {
	if (!bgmEl) {
		bgmEl = new Audio(bgmUrl);
		bgmEl.loop = true;
		bgmEl.volume = 0.3;
		bgmEl.preload = "auto";
	}
	return bgmEl;
}

// play()가 autoplay 정책으로 reject되면 첫 user gesture에서 재시도한다.
// bgmOn 상태는 건드리지 않아야 사용자의 의도를 잃지 않는다.
function armGestureResume() {
	if (gestureListenerAttached) return;
	gestureListenerAttached = true;
	const resume = () => {
		gestureListenerAttached = false;
		document.removeEventListener("pointerdown", resume);
		document.removeEventListener("keydown", resume);
		document.removeEventListener("touchstart", resume);
		if (bgmOn) getBgmEl().play().catch(armGestureResume);
	};
	document.addEventListener("pointerdown", resume, { once: true });
	document.addEventListener("keydown", resume, { once: true });
	document.addEventListener("touchstart", resume, { once: true });
}

function tryPlayBgm() {
	getBgmEl()
		.play()
		.catch(() => {
			armGestureResume();
		});
}

// 페이지 로드 시 이전 세션에서 켜진 상태였다면 자동 재생을 시도한다.
if (bgmOn) tryPlayBgm();

export function isBgmOn(): boolean {
	return bgmOn;
}

export function setBgmOn(v: boolean) {
	bgmOn = v;
	localStorage.setItem("bgmOn", String(v));
	if (v) {
		tryPlayBgm();
	} else {
		getBgmEl().pause();
	}
}
