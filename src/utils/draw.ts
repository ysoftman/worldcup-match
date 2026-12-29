import type { Confederation, Country } from "../data/countries";
import { ALL_COUNTRIES } from "../data/countries";
import type { DrawEdition, FixedSlot } from "../data/drawEditions";

export const DRAW_GROUP_NAMES = [
	"A조",
	"B조",
	"C조",
	"D조",
	"E조",
	"F조",
	"G조",
	"H조",
];
const GROUP_COUNT = 8;
const POT_COUNT = 4;
const POT_SIZE = 8;

export interface DrawTeam {
	country: Country;
	/** 그 대회 당시 소속 대륙 */
	conf: Confederation;
	/** 그 대회 당시 FIFA 랭킹 */
	rank: number;
	/** 0 = 1포트 ... 3 = 4포트 */
	pot: number;
}

export type SkipReason = "uefaMax" | "sameConf" | "deadEnd";

export interface DrawSkip {
	group: number;
	reason: SkipReason;
}

/** 공 하나 = 단계 하나 */
export interface DrawStep {
	team: DrawTeam;
	group: number;
	/** 조 안 자리 (= 포트 번호) */
	slot: number;
	/** 규칙 때문에 건너뛴 조 (A→H 순서) */
	skipped: DrawSkip[];
	/** 추첨 전에 정해진 자리면 그 이유 */
	fixed?: FixedSlot["role"];
}

export interface DrawResult {
	pots: DrawTeam[][];
	steps: DrawStep[];
	/** [조][자리] */
	groups: DrawTeam[][];
}

export type Rng = () => number;

function findCountry(code: string): Country {
	const c = ALL_COUNTRIES.find((x) => x.code === code);
	if (!c) throw new Error(`국가 코드 ${code}를 찾을 수 없습니다`);
	return c;
}

const byRank = (a: DrawTeam, b: DrawTeam) =>
	a.rank - b.rank || a.country.code.localeCompare(b.country.code);

/**
 * 실제 추첨과 같은 기준으로 4포트를 나눈다.
 * 1포트: 개최국 + seeds (없으면 랭킹 상위)
 * 2·3·4포트: confPots 대회는 대륙별, 아니면 랭킹 순으로 8팀씩. pot4Forced 는 4포트
 * overflow 대회는 넘치는 팀을 rng 로 뽑아 옮기므로 부를 때마다 포트가 다를 수 있다.
 */
export function buildPots(
	edition: DrawEdition,
	rng: Rng = Math.random,
): DrawTeam[][] {
	const make = (code: string, pot: number): DrawTeam => {
		const country = findCountry(code);
		return {
			country,
			conf: edition.confOverride?.[code] ?? country.conf,
			rank: edition.ranks[code],
			pot,
		};
	};
	const codes = Object.keys(edition.ranks);
	const forced4 = new Set(edition.pot4Forced ?? []);
	const hosts = new Set(edition.hosts);
	const others = codes
		.filter((c) => !hosts.has(c) && !forced4.has(c))
		.map((c) => make(c, -1))
		.sort(byRank);
	const seeds = new Set(
		edition.seeds ??
			others.slice(0, POT_SIZE - hosts.size).map((t) => t.country.code),
	);
	const pot1 = [
		...edition.hosts.map((c) => make(c, 0)),
		...others.filter((t) => seeds.has(t.country.code)),
	];
	const rest = others.filter((t) => !seeds.has(t.country.code));
	const lowerPots = edition.confPots
		? edition.confPots.map((confs) =>
				rest.filter((t) => confs.includes(t.conf)),
			)
		: [
				rest.slice(0, POT_SIZE),
				rest.slice(POT_SIZE, POT_SIZE * 2),
				rest.slice(POT_SIZE * 2),
			];
	lowerPots[2].push(...[...forced4].map((c) => make(c, 3)));
	const rawPots = [pot1, ...lowerPots];
	if (edition.overflow) {
		const { from, to } = edition.overflow;
		const shuffled = shuffleWith(rawPots[from], rng);
		rawPots[from] = shuffled.slice(0, POT_SIZE);
		rawPots[to].push(...shuffled.slice(POT_SIZE));
	}
	const pots = rawPots.map((pot, i) =>
		pot.map((t) => ({ ...t, pot: i })).sort(byRank),
	);
	for (const pot of pots) {
		if (pot.length !== POT_SIZE) {
			throw new Error(`${edition.presetId} 포트 크기 ${pot.length} ≠ 8`);
		}
	}
	return pots;
}

/** 대륙별 포트 대회에서 자기 대륙이 아닌 포트에 들어간 팀 (유럽 8팀 초과분) */
export function outOfConfTeams(
	edition: DrawEdition,
	pots: DrawTeam[][],
): DrawTeam[] {
	const { confPots } = edition;
	if (!confPots) return [];
	return pots
		.slice(1)
		.flatMap((pot, i) => pot.filter((t) => !confPots[i].includes(t.conf)));
}

/** 대륙 규칙: 유럽은 한 조 최대 2팀, 다른 대륙은 1팀 */
export function ruleViolation(
	group: (DrawTeam | null)[],
	team: DrawTeam,
): Exclude<SkipReason, "deadEnd"> | null {
	const same = group.filter((t) => t !== null && t.conf === team.conf).length;
	if (team.conf === "UEFA") return same >= 2 ? "uefaMax" : null;
	return same >= 1 ? "sameConf" : null;
}

type Board = (DrawTeam | null)[][];

function hasUefa(group: (DrawTeam | null)[]): boolean {
	return group.some((t) => t !== null && t.conf === "UEFA");
}

/**
 * 포트마다 남은 팀을 지금 들어갈 수 있는 조에 하나씩 짝지을 수 있는지 (이분 매칭).
 * 조에 팀이 늘면 규칙은 더 까다로워지기만 하므로, 여기서 안 되면 더 볼 필요가 없다.
 */
function canMatchPots(board: Board, queue: DrawTeam[], from: number): boolean {
	const teams = queue.slice(from);
	/** 자리(조 × 포트) → 그 자리를 잡은 팀 */
	const owner = new Map<number, number>();
	const assign = (i: number, seen: Set<number>): boolean => {
		const team = teams[i];
		for (let gi = 0; gi < GROUP_COUNT; gi++) {
			if (seen.has(gi) || board[gi][team.pot] !== null) continue;
			if (ruleViolation(board[gi], team)) continue;
			seen.add(gi);
			const seat = gi * POT_COUNT + team.pot;
			const prev = owner.get(seat);
			if (prev === undefined || assign(prev, seen)) {
				owner.set(seat, i);
				return true;
			}
		}
		return false;
	};
	return teams.every((_, i) => assign(i, new Set()));
}

/** 남은 팀을 규칙대로 모두 넣을 수 있는지 (모든 조 유럽 1팀 이상 포함) */
function canComplete(board: Board, queue: DrawTeam[], from = 0): boolean {
	if (from === queue.length) return board.every(hasUefa);
	let uefaLeft = 0;
	for (let i = from; i < queue.length; i++) {
		if (queue[i].conf === "UEFA") uefaLeft++;
	}
	const missing = board.filter((g) => !hasUefa(g)).length;
	if (missing > uefaLeft) return false;
	if (!canMatchPots(board, queue, from)) return false;

	const team = queue[from];
	for (let gi = 0; gi < GROUP_COUNT; gi++) {
		if (board[gi][team.pot] !== null) continue;
		if (ruleViolation(board[gi], team)) continue;
		board[gi][team.pot] = team;
		const ok = canComplete(board, queue, from + 1);
		board[gi][team.pot] = null;
		if (ok) return true;
	}
	return false;
}

function shuffleWith<T>(arr: T[], rng: Rng): T[] {
	const a = [...arr];
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

/**
 * 조 추첨 전체를 미리 계산한다.
 * 1) 고정 자리 → 2) 1포트 나머지를 빈 조에 A→H 순서로 →
 * 3) 2·3·4포트는 공을 하나씩 뽑아 규칙을 지키면서 남은 추첨이 막히지 않는
 *    첫 조에 넣는다 (2018·2022 FIFA 방식).
 */
export function runDraw(
	edition: DrawEdition,
	rng: Rng = Math.random,
): DrawResult {
	const pots = buildPots(edition, rng);
	const board: Board = Array.from({ length: GROUP_COUNT }, () =>
		Array<DrawTeam | null>(POT_COUNT).fill(null),
	);
	const steps: DrawStep[] = [];
	const byCode = new Map(pots.flat().map((t) => [t.country.code, t]));

	const fixedCodes = new Set<string>();
	for (const f of [...edition.fixed].sort((a, b) => a.group - b.group)) {
		const team = byCode.get(f.code);
		if (!team) throw new Error(`${edition.presetId} 고정 팀 ${f.code} 없음`);
		board[f.group][team.pot] = team;
		fixedCodes.add(f.code);
		steps.push({
			team,
			group: f.group,
			slot: team.pot,
			skipped: [],
			fixed: f.role,
		});
	}

	// 추첨 순서: 포트별로 무작위
	const order = pots.flatMap((pot) =>
		shuffleWith(
			pot.filter((t) => !fixedCodes.has(t.country.code)),
			rng,
		),
	);

	for (let k = 0; k < order.length; k++) {
		const team = order[k];
		const skipped: DrawSkip[] = [];
		let placed = -1;
		for (let gi = 0; gi < GROUP_COUNT; gi++) {
			if (board[gi][team.pot] !== null) continue;
			const violation = ruleViolation(board[gi], team);
			if (violation) {
				skipped.push({ group: gi, reason: violation });
				continue;
			}
			board[gi][team.pot] = team;
			if (canComplete(board, order, k + 1)) {
				placed = gi;
				break;
			}
			board[gi][team.pot] = null;
			skipped.push({ group: gi, reason: "deadEnd" });
		}
		if (placed < 0) {
			throw new Error(
				`${edition.presetId} 추첨 실패: ${team.country.code} 를 넣을 조가 없습니다`,
			);
		}
		steps.push({ team, group: placed, slot: team.pot, skipped });
	}

	const groups = board.map((g) =>
		g.map((t) => {
			if (!t) throw new Error("빈 자리가 남았습니다");
			return t;
		}),
	);
	return { pots, steps, groups };
}

/** 추첨 결과를 조별리그 생성용 형태로 바꾼다 */
export function toPresetGroups(
	groups: DrawTeam[][],
): { name: string; teams: Country[] }[] {
	return groups.map((g, i) => ({
		name: DRAW_GROUP_NAMES[i],
		teams: g.map((t) => t.country),
	}));
}
