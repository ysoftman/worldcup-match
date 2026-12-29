import {
	ArrowClockwise,
	FastForward,
	ListChecks,
	Pause,
	Play,
	SkipForward,
	SpeakerHigh,
	SpeakerSlash,
	Trophy,
} from "@phosphor-icons/react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { Country } from "../data/countries";
import type { DrawEdition } from "../data/drawEditions";
import type { Locale } from "../i18n";
import { useI18n } from "../i18nContext";
import {
	DRAW_GROUP_NAMES,
	type DrawSkip,
	type DrawStep,
	outOfConfTeams,
	runDraw,
	toPresetGroups,
} from "../utils/draw";
import {
	playBallOpen,
	playBallShuffle,
	playDrawPlaced,
	playVictory,
} from "../utils/sounds";

interface DrawCeremonyProps {
	edition: DrawEdition;
	soundOn: boolean;
	onToggleSound: () => void;
	/** 추첨 결과로 조별리그 시작 */
	onComplete: (groups: { name: string; teams: Country[] }[]) => void;
	/** 실제 조편성으로 조별리그 시작 */
	onUseActual: () => void;
}

/** 공 하나의 연출 단계: 손 넣기 → 공 열기 → 조로 이동 */
type Stage = "idle" | "reach" | "open" | "fly";

const TIMING = { intro: 1800, gap: 350, reach: 800, open: 1300, fly: 600 };
const TIMING_REDUCED = { intro: 1200, gap: 250, reach: 0, open: 1000, fly: 0 };

const DATE_LOCALE: Record<Locale, string> = {
	ko: "ko-KR",
	en: "en-US",
	ja: "ja-JP",
	cn: "zh-CN",
	fr: "fr-FR",
};

function formatRankingDate(yyyymm: string, locale: Locale): string {
	const [y, m] = yyyymm.split("-").map(Number);
	return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
		year: "numeric",
		month: "long",
	}).format(new Date(y, m - 1, 1));
}

function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
	);
}

// 팔 각도 (어깨 기준, 0deg = 아래로 늘어뜨림)
const ARM_ANGLE: Record<Stage, number> = {
	idle: 14,
	reach: -24,
	open: 150,
	fly: 120,
};

/** 만화 사회자 (승부차기 골키퍼와 같은 그림체: 큰 머리, 굵은 외곽선, 단색) */
function Presenter({ stage }: { stage: Stage }) {
	const { t } = useI18n();
	const ink = "#26221f";
	const suit = "#23324d";
	const skin = "#f2c79a";
	return (
		<svg
			className={`presenter presenter-${stage}`}
			viewBox="0 0 120 150"
			role="img"
			aria-label={t("draw.presenter")}
			strokeLinejoin="round"
			strokeLinecap="round"
		>
			{/* 몸통 (정장) */}
			<path
				d="M 28 150 L 30 86 Q 31 70 46 67 L 74 67 Q 89 70 90 86 L 92 150 Z"
				fill={suit}
				stroke={ink}
				strokeWidth="2"
			/>
			{/* 셔츠 + 넥타이 */}
			<path
				d="M 49 67 L 71 67 L 60 96 Z"
				fill="#ffffff"
				stroke={ink}
				strokeWidth="1.6"
			/>
			<path
				d="M 57 70 L 63 70 L 64.5 90 L 60 97 L 55.5 90 Z"
				fill="#e6b73c"
				stroke={ink}
				strokeWidth="1.4"
			/>
			{/* 옷깃 */}
			<path
				d="M 46 67 L 56 98 L 44 84 Z"
				fill="#1a2740"
				stroke={ink}
				strokeWidth="1.4"
			/>
			<path
				d="M 74 67 L 64 98 L 76 84 Z"
				fill="#1a2740"
				stroke={ink}
				strokeWidth="1.4"
			/>
			{/* 가슴 포켓 행커치프 */}
			<path
				d="M 77 92 L 85 92 L 83 97 L 79 97 Z"
				fill="#ffffff"
				stroke={ink}
				strokeWidth="1.2"
			/>

			{/* 오른팔 (화면 오른쪽): 가만히 */}
			<path
				d="M 86 80 Q 96 100 95 122"
				fill="none"
				stroke={ink}
				strokeWidth="13"
			/>
			<path
				d="M 86 80 Q 96 100 95 122"
				fill="none"
				stroke={suit}
				strokeWidth="9.5"
			/>
			<circle
				cx="95"
				cy="126"
				r="6"
				fill={skin}
				stroke={ink}
				strokeWidth="1.8"
			/>

			{/* 목 + 머리 */}
			<rect
				x="53"
				y="52"
				width="14"
				height="16"
				rx="5"
				fill={skin}
				stroke={ink}
				strokeWidth="1.8"
			/>
			<circle
				cx="36"
				cy="36"
				r="6"
				fill={skin}
				stroke={ink}
				strokeWidth="1.8"
			/>
			<circle
				cx="84"
				cy="36"
				r="6"
				fill={skin}
				stroke={ink}
				strokeWidth="1.8"
			/>
			<circle cx="60" cy="33" r="24" fill={skin} stroke={ink} strokeWidth="2" />
			<path
				d="M 36 30 Q 37 8 60 8 Q 84 8 84 30 Q 76 20 64 19 Q 52 23 36 30 Z"
				fill="#3b2a20"
				stroke={ink}
				strokeWidth="1.8"
			/>
			<ellipse cx="51" cy="35" rx="2.6" ry="3.4" fill={ink} />
			<ellipse cx="69" cy="35" rx="2.6" ry="3.4" fill={ink} />
			<circle cx="46" cy="42" r="3.2" fill="#f08a7a" opacity="0.5" />
			<circle cx="74" cy="42" r="3.2" fill="#f08a7a" opacity="0.5" />
			{stage === "open" ? (
				<ellipse
					cx="60"
					cy="45"
					rx="5"
					ry="4"
					fill="#7a2e2e"
					stroke={ink}
					strokeWidth="1.6"
				/>
			) : (
				<path
					d="M 52 44 Q 60 50 68 44"
					fill="none"
					stroke={ink}
					strokeWidth="2"
				/>
			)}

			{/* 왼팔 (화면 왼쪽): 그릇에 넣었다가 공을 들어 올린다 */}
			<g transform="translate(34 80)">
				<g
					className="presenter-arm"
					style={{ transform: `rotate(${ARM_ANGLE[stage]}deg)` }}
				>
					<path d="M 0 0 L 0 44" fill="none" stroke={ink} strokeWidth="13" />
					<path d="M 0 0 L 0 44" fill="none" stroke={suit} strokeWidth="9.5" />
					<circle
						cx="0"
						cy="48"
						r="6"
						fill={skin}
						stroke={ink}
						strokeWidth="1.8"
					/>
					{(stage === "open" || stage === "fly") && (
						<g className="presenter-ball">
							<path
								d="M -10 60 A 10 10 0 0 1 10 60 Z"
								fill="#e6b73c"
								stroke={ink}
								strokeWidth="1.6"
								className="ball-half ball-top"
							/>
							<path
								d="M -10 60 A 10 10 0 0 0 10 60 Z"
								fill="#ffffff"
								stroke={ink}
								strokeWidth="1.6"
								className="ball-half ball-bottom"
							/>
						</g>
					)}
				</g>
			</g>
		</svg>
	);
}

export function DrawCeremony({
	edition,
	soundOn,
	onToggleSound,
	onComplete,
	onUseActual,
}: DrawCeremonyProps) {
	const { t, tName, tGroup, locale } = useI18n();
	const [result, setResult] = useState(() => runDraw(edition));
	const fixedCount = useMemo(
		() => result.steps.filter((s) => s.fixed).length,
		[result],
	);
	const [cursor, setCursor] = useState(fixedCount);
	const [stage, setStage] = useState<Stage>("idle");
	const [playing, setPlaying] = useState(true);
	const [flyDelta, setFlyDelta] = useState<{ x: number; y: number } | null>(
		null,
	);
	const [timing] = useState(() =>
		prefersReducedMotion() ? TIMING_REDUCED : TIMING,
	);

	const revealRef = useRef<HTMLDivElement>(null);
	const slotRefs = useRef<Map<string, HTMLLIElement>>(new Map());

	const { steps } = result;
	const done = cursor >= steps.length;
	const current: DrawStep | null = stage === "idle" ? null : steps[cursor];
	const nextStep: DrawStep | undefined = steps[cursor];
	const activePot = current?.team.pot ?? nextStep?.team.pot ?? 3;

	// 쉬고 있을 때 다음 공을 자동으로 시작
	useEffect(() => {
		if (stage !== "idle" || !playing || done) return;
		const wait = cursor === fixedCount ? timing.intro : timing.gap;
		const id = setTimeout(() => setStage("reach"), wait);
		return () => clearTimeout(id);
	}, [stage, playing, done, cursor, fixedCount, timing]);

	// 공 하나의 연출
	useEffect(() => {
		if (stage === "idle") return;
		let id: ReturnType<typeof setTimeout>;
		if (stage === "reach") {
			playBallShuffle();
			id = setTimeout(() => setStage("open"), timing.reach);
		} else if (stage === "open") {
			playBallOpen();
			id = setTimeout(() => setStage("fly"), timing.open);
		} else {
			id = setTimeout(() => {
				playDrawPlaced();
				setCursor((c) => c + 1);
				setFlyDelta(null);
				setStage("idle");
			}, timing.fly);
		}
		return () => clearTimeout(id);
	}, [stage, timing]);

	// 공개 카드가 들어갈 조 칸까지 날아갈 거리
	useLayoutEffect(() => {
		if (stage !== "fly" || !current) return;
		const card = revealRef.current;
		const slot = slotRefs.current.get(`${current.group}-${current.slot}`);
		if (!card || !slot) return;
		const a = card.getBoundingClientRect();
		const b = slot.getBoundingClientRect();
		setFlyDelta({
			x: b.left + b.width / 2 - (a.left + a.width / 2),
			y: b.top + b.height / 2 - (a.top + a.height / 2),
		});
	}, [stage, current]);

	// 추첨 완료 효과음
	const wasDone = useRef(done);
	useEffect(() => {
		if (done && !wasDone.current) playVictory();
		wasDone.current = done;
	}, [done]);

	const togglePlay = useCallback(() => setPlaying((p) => !p), []);

	const nextBall = useCallback(() => {
		if (stage === "idle" && !done) setStage("reach");
	}, [stage, done]);

	const finishAll = useCallback(() => {
		setPlaying(false);
		setStage("idle");
		setFlyDelta(null);
		setCursor(steps.length);
	}, [steps.length]);

	const redraw = useCallback(() => {
		const next = runDraw(edition);
		setResult(next);
		setCursor(next.steps.filter((s) => s.fixed).length);
		setStage("idle");
		setFlyDelta(null);
		setPlaying(true);
	}, [edition]);

	// 조 보드에 보이는 팀: 이미 들어간 공까지
	const placed = useMemo(() => {
		const map = new Map<string, DrawStep>();
		for (const s of steps.slice(0, cursor)) map.set(`${s.group}-${s.slot}`, s);
		return map;
	}, [steps, cursor]);

	// 그릇에 남은 공: 아직 안 뽑힌 팀 (꺼낸 공은 바로 빠진다)
	const outCodes = useMemo(() => {
		const set = new Set(steps.slice(0, cursor).map((s) => s.team.country.code));
		// 손을 넣는 동안은 아직 그릇 안, 공을 꺼내면 빠진다
		if (current && stage !== "reach") set.add(current.team.country.code);
		return set;
	}, [steps, cursor, current, stage]);

	const lastPlaced = cursor > fixedCount ? steps[cursor - 1] : null;

	const skipText = (s: DrawSkip, step: DrawStep) =>
		t(`draw.skip.${s.reason}`, {
			group: tGroup(DRAW_GROUP_NAMES[s.group]),
			conf: t(`conf.${step.team.conf}`),
		});

	const fixedSteps = steps.slice(0, fixedCount);
	const drawnCount = Math.max(0, cursor - fixedCount);
	const totalDraws = steps.length - fixedCount;

	const basisKey = edition.seeds
		? "draw.seedBasis"
		: edition.confPots
			? "draw.confBasis"
			: "draw.rankingBasis";
	const guests = outOfConfTeams(edition, result.pots);

	let announce: string;
	if (done) announce = t("draw.done");
	else if (cursor === fixedCount && stage === "idle")
		announce = fixedSteps
			.map((s) =>
				t("draw.fixedLine", {
					role: t(`draw.${s.fixed}`),
					flag: s.team.country.flag,
					name: tName(s.team.country),
					group: tGroup(DRAW_GROUP_NAMES[s.group]),
				}),
			)
			.join(" · ");
	else announce = t("draw.drawing", { n: activePot + 1 });

	return (
		<section className="draw" aria-label={t("phase.draw")}>
			<div className="draw-head">
				<div>
					<h2 className="section-title draw-title">
						{t("draw.title", { name: t(`preset.${edition.presetId}`) })}
					</h2>
					<p className="draw-basis">
						{t(basisKey, {
							date: formatRankingDate(edition.rankingDate, locale),
						})}
					</p>
					{guests.length > 0 && (
						<p className="draw-basis">
							{t("draw.potGuests", {
								n: guests[0].pot + 1,
								teams: guests.map((tm) => tName(tm.country)).join(", "),
							})}
						</p>
					)}
				</div>
				<div className="draw-toolbar">
					{!done ? (
						<>
							<button type="button" className="btn btn-sm" onClick={togglePlay}>
								{playing ? (
									<Pause size={16} weight="bold" />
								) : (
									<Play size={16} weight="bold" />
								)}
								{playing ? t("draw.pause") : t("draw.resume")}
							</button>
							<button
								type="button"
								className="btn btn-sm"
								onClick={nextBall}
								disabled={playing || stage !== "idle"}
							>
								<SkipForward size={16} weight="bold" />
								{t("draw.next")}
							</button>
							<button type="button" className="btn btn-sm" onClick={finishAll}>
								<FastForward size={16} weight="bold" />
								{t("draw.finish")}
							</button>
						</>
					) : (
						<>
							<button
								type="button"
								className="btn btn-primary btn-sm"
								onClick={() => onComplete(toPresetGroups(result.groups))}
							>
								<Trophy size={16} weight="bold" />
								{t("draw.startGroup")}
							</button>
							<button type="button" className="btn btn-sm" onClick={redraw}>
								<ArrowClockwise size={16} weight="bold" />
								{t("draw.redraw")}
							</button>
						</>
					)}
					<button
						type="button"
						className="btn btn-sm"
						aria-pressed={soundOn}
						onClick={onToggleSound}
						title={soundOn ? t("toggle.sound.off") : t("toggle.sound.on")}
					>
						{soundOn ? (
							<SpeakerHigh size={16} weight="bold" />
						) : (
							<SpeakerSlash size={16} weight="bold" />
						)}
						{soundOn ? t("draw.soundOn") : t("draw.soundOff")}
					</button>
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						onClick={onUseActual}
					>
						<ListChecks size={16} weight="bold" />
						{t("draw.useActual")}
					</button>
				</div>
			</div>

			<div className="draw-announce panel" aria-live="polite">
				<span className="draw-announce-text">{announce}</span>
				<span className="num draw-progress">
					{drawnCount}/{totalDraws}
				</span>
			</div>

			<div className="draw-stage panel">
				<div
					className="draw-presenter-wrap"
					style={{ left: `${(activePot + 0.5) * 25}%` }}
				>
					<Presenter stage={stage} />
				</div>

				<div className="draw-bowls">
					{result.pots.map((pot, p) => {
						const left = pot.filter((tm) => !outCodes.has(tm.country.code));
						const active = p === activePot && !done;
						return (
							<div
								// biome-ignore lint/suspicious/noArrayIndexKey: 포트는 항상 1~4 순서로 고정된 자리다
								key={`pot-${p + 1}`}
								className={`draw-bowl-col ${active ? "is-active" : ""}`}
							>
								<div
									className={`draw-bowl ${active && stage === "reach" ? "is-shaking" : ""}`}
								>
									{left.map((tm) => (
										<span
											key={tm.country.code}
											className={`draw-ball pot-${p + 1}`}
											title={tName(tm.country)}
										>
											{tm.country.flag}
										</span>
									))}
								</div>
								<span className="draw-bowl-label">
									{t("draw.pot", { n: p + 1 })}
									<span className="num">{left.length}</span>
								</span>
							</div>
						);
					})}
				</div>

				{current && (stage === "open" || stage === "fly") && (
					<div
						ref={revealRef}
						className={`draw-reveal pot-${current.team.pot + 1} ${stage === "fly" ? "is-flying" : ""}`}
						style={{
							// 사회자를 가리지 않도록 반대쪽 절반에 띄운다
							left: activePot < 2 ? "68%" : "32%",
							transform:
								stage === "fly" && flyDelta
									? `translate(calc(-50% + ${flyDelta.x}px), calc(-50% + ${flyDelta.y}px)) scale(0.3)`
									: undefined,
						}}
					>
						<span className="draw-reveal-flag">
							{current.team.country.flag}
						</span>
						<span className="draw-reveal-name">
							{tName(current.team.country)}
						</span>
						<span className="draw-reveal-meta">
							{t("draw.pot", { n: current.team.pot + 1 })} ·{" "}
							{t("draw.rank", { rank: current.team.rank })}
						</span>
						{current.skipped.length > 0 && (
							<ul className="draw-skips">
								{current.skipped.map((s) => (
									<li key={s.group}>{skipText(s, current)}</li>
								))}
							</ul>
						)}
						<span className="draw-reveal-to">
							{t("draw.to", { group: tGroup(DRAW_GROUP_NAMES[current.group]) })}
						</span>
					</div>
				)}
			</div>

			<div className="draw-board">
				{DRAW_GROUP_NAMES.map((name, gi) => (
					<div key={name} className="draw-group panel">
						<h3 className="draw-group-name">{tGroup(name)}</h3>
						<ol className="draw-slots">
							{[0, 1, 2, 3].map((slot) => {
								const s = placed.get(`${gi}-${slot}`);
								const key = `${gi}-${slot}`;
								const isNew =
									lastPlaced !== null &&
									lastPlaced.group === gi &&
									lastPlaced.slot === slot;
								const isTarget =
									current !== null &&
									current.group === gi &&
									current.slot === slot;
								return (
									<li
										key={key}
										ref={(el) => {
											if (el) slotRefs.current.set(key, el);
											else slotRefs.current.delete(key);
										}}
										className={`draw-slot pot-${slot + 1} ${s ? "is-filled" : ""} ${isNew ? "is-new" : ""} ${isTarget ? "is-target" : ""}`}
									>
										<span className="draw-slot-pot num">{slot + 1}</span>
										{s ? (
											<>
												<span className="draw-slot-flag">
													{s.team.country.flag}
												</span>
												<span className="draw-slot-name">
													{tName(s.team.country)}
												</span>
												{s.fixed ? (
													<span className="draw-slot-role">
														{t(`draw.${s.fixed}`)}
													</span>
												) : (
													<span className="draw-slot-rank num">
														{s.team.rank}
													</span>
												)}
											</>
										) : (
											<span className="draw-slot-empty">—</span>
										)}
									</li>
								);
							})}
						</ol>
					</div>
				))}
			</div>
		</section>
	);
}
