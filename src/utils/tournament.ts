import type { Country } from "../data/countries";
import { ALL_COUNTRIES } from "../data/countries";
import type {
	Group,
	GroupMatch,
	GroupStanding,
	Match,
	TeamStats,
	TournamentSize,
} from "../types";
import { getFormation } from "../types";
import { getSquad } from "./playerLoader";

export function shuffle<T>(array: T[]): T[] {
	const arr = [...array];
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[arr[i], arr[j]] = [arr[j], arr[i]];
	}
	return arr;
}

export function selectTeams(count: number): Country[] {
	return shuffle(ALL_COUNTRIES).slice(0, count);
}

const GROUP_NAMES_8 = ["A조", "B조", "C조", "D조", "E조", "F조", "G조", "H조"];
const GROUP_NAMES_12 = [
	"A조",
	"B조",
	"C조",
	"D조",
	"E조",
	"F조",
	"G조",
	"H조",
	"I조",
	"J조",
	"K조",
	"L조",
];
const GROUP_NAMES_16 = [...GROUP_NAMES_12, "M조", "N조", "O조", "P조"];

// 프리셋 조편성으로 그룹 생성
export function createGroupsFromPreset(
	presetGroups: { name: string; teams: Country[] }[],
): Group[] {
	return presetGroups.map((pg) => {
		const matches = createGroupMatches(pg.teams, pg.name);
		const standings = pg.teams.map((team) => ({
			team,
			played: 0,
			wins: 0,
			draws: 0,
			losses: 0,
			goalsFor: 0,
			goalsAgainst: 0,
			points: 0,
		}));
		return {
			name: pg.name,
			teams: pg.teams,
			matches,
			standings,
			played: false,
		};
	});
}

// 팀을 조로 나누기
export function createGroups(teams: Country[], size: TournamentSize): Group[] {
	const groupCount = size === 64 ? 16 : size === 48 ? 12 : 8;
	const teamsPerGroup = 4;
	const groupNames =
		size === 64 ? GROUP_NAMES_16 : size === 48 ? GROUP_NAMES_12 : GROUP_NAMES_8;
	const groups: Group[] = [];

	for (let i = 0; i < groupCount; i++) {
		const groupTeams = teams.slice(
			i * teamsPerGroup,
			i * teamsPerGroup + teamsPerGroup,
		);
		const matches = createGroupMatches(groupTeams, groupNames[i]);
		const standings = groupTeams.map((team) => ({
			team,
			played: 0,
			wins: 0,
			draws: 0,
			losses: 0,
			goalsFor: 0,
			goalsAgainst: 0,
			points: 0,
		}));
		groups.push({
			name: groupNames[i],
			teams: groupTeams,
			matches,
			standings,
			played: false,
		});
	}
	return groups;
}

// 조별 라운드 로빈 매치 생성 (4팀 → 6경기)
function createGroupMatches(teams: Country[], groupName: string): GroupMatch[] {
	const matches: GroupMatch[] = [];
	let idx = 0;
	for (let i = 0; i < teams.length; i++) {
		for (let j = i + 1; j < teams.length; j++) {
			matches.push({
				id: `${groupName}-${idx}`,
				team1: teams[i],
				team2: teams[j],
				score1: 0,
				score2: 0,
				played: false,
			});
			idx++;
		}
	}
	return matches;
}

// 랭킹 기반 팀 전력 (랭킹 높을수록 강함)
// modifier: -2 ~ +2 (각 레벨당 ±0.4 전력 변동)
function rankToPower(rank: number, modifier = 0): number {
	const base = Math.max(0.8, 3.0 - (rank - 1) * 0.016);
	return base + modifier * 0.4;
}

// 선발 XI 평균 능력치 기반 미세 보정 (-0.2 ~ +0.2)
function getXIModifier(
	country: Country,
	selectedXI?: Map<string, Set<number>>,
	squadEdition: string | null = null,
): number {
	const xiIds = selectedXI?.get(country.code);
	if (xiIds?.size !== 11) return 0;

	const squad = getSquad(country, squadEdition);
	const xi = squad.filter((p) => xiIds.has(p.id));
	if (xi.length === 0) return 0;

	const xiAvg = xi.reduce((s, p) => s + p.overall, 0) / xi.length;
	const squadAvg = squad.reduce((s, p) => s + p.overall, 0) / squad.length;

	return (xiAvg - squadAvg) / 50;
}

// 월드컵 팀당 평균 득점 (2002~2022 본선 경기당 약 2.6골)
const AVG_TEAM_GOALS = 1.3;
// 전력 차 1 당 골 기대값 배율 (e^0.6 ≈ 1.8배, 상대는 1/1.8배)
const POWER_WEIGHT = 0.6;
// 포메이션 공격/수비 보정 1 당 골 기대값 배율 (e^0.3 ≈ 1.35배)
const FORMATION_WEIGHT = 0.3;
const MIN_EXPECTED_GOALS = 0.15;
const MAX_EXPECTED_GOALS = 3.2;
// 진 팀(또는 무승부 양 팀)의 최대 득점, 한 경기 최대 합계 득점
export const MAX_LOSER_GOALS = 3;
export const MAX_TOTAL_GOALS = 8;
// 양 팀 모두 3골 이상일 때 최대 합계 (4:3, 3:3 까지 — 5:3 등은 다시 뽑는다)
export const MAX_BOTH_SCORING_TOTAL = 7;

interface MatchContext {
	modifiers?: Map<string, number>;
	formations?: Map<string, string>;
	selectedXI?: Map<string, Set<number>>;
	squadEdition?: string | null;
}

// 양 팀 골 기대값: 평균 득점을 전력 차와 포메이션 상성으로 나눈다.
// 두 팀이 함께 많이 넣는 경우가 없도록 합이 아니라 비율로 강약을 정한다.
export function expectedGoals(
	team1: Country,
	team2: Country,
	ctx: MatchContext = {},
): [number, number] {
	const p1 =
		rankToPower(team1.rank, ctx.modifiers?.get(team1.code) ?? 0) +
		getXIModifier(team1, ctx.selectedXI, ctx.squadEdition);
	const p2 =
		rankToPower(team2.rank, ctx.modifiers?.get(team2.code) ?? 0) +
		getXIModifier(team2, ctx.selectedXI, ctx.squadEdition);
	const f1 = getFormation(ctx.formations?.get(team1.code));
	const f2 = getFormation(ctx.formations?.get(team2.code));
	const diff = p1 - p2;
	const clampGoals = (v: number) =>
		Math.min(MAX_EXPECTED_GOALS, Math.max(MIN_EXPECTED_GOALS, v));
	const l1 =
		AVG_TEAM_GOALS *
		Math.exp(POWER_WEIGHT * diff + FORMATION_WEIGHT * (f1.atkMod - f2.defMod));
	const l2 =
		AVG_TEAM_GOALS *
		Math.exp(-POWER_WEIGHT * diff + FORMATION_WEIGHT * (f2.atkMod - f1.defMod));
	return [clampGoals(l1), clampGoals(l2)];
}

// 포아송 분포에서 골 수 하나 뽑기 (평균 = lambda)
function poissonGoals(lambda: number, rand: () => number): number {
	let goals = 0;
	let p = Math.exp(-lambda);
	let cdf = p;
	const u = rand();
	while (u > cdf && goals < MAX_TOTAL_GOALS) {
		goals++;
		p *= lambda / goals;
		cdf += p;
	}
	return goals;
}

export function isRealisticScore(s1: number, s2: number): boolean {
	const lo = Math.min(s1, s2);
	const total = s1 + s2;
	if (lo > MAX_LOSER_GOALS || total > MAX_TOTAL_GOALS) return false;
	return lo < 3 || total <= MAX_BOTH_SCORING_TOTAL;
}

// 실제 축구에서 보기 힘든 점수(7:5 등)는 다시 뽑는다
export function realisticScore(
	l1: number,
	l2: number,
	rand: () => number = Math.random,
): [number, number] {
	for (let i = 0; i < 50; i++) {
		const s1 = poissonGoals(l1, rand);
		const s2 = poissonGoals(l2, rand);
		if (isRealisticScore(s1, s2)) return [s1, s2];
	}
	// 거의 일어나지 않지만, 끝까지 안 나오면 기대값이 큰 쪽만 득점
	return l1 >= l2
		? [Math.min(3, Math.round(l1)), 0]
		: [0, Math.min(3, Math.round(l2))];
}

// 단일 조별 매치 시뮬레이션 (무승부 허용, 랭킹+modifier+포메이션 반영)
export function simulateGroupMatch(
	match: GroupMatch,
	modifiers?: Map<string, number>,
	formations?: Map<string, string>,
	selectedXI?: Map<string, Set<number>>,
	squadEdition: string | null = null,
): GroupMatch {
	const [l1, l2] = expectedGoals(match.team1, match.team2, {
		modifiers,
		formations,
		selectedXI,
		squadEdition,
	});
	const [score1, score2] = realisticScore(l1, l2);
	return { ...match, score1, score2, played: true };
}

// 플레이된 매치 기반 순위 재계산
export function recalcStandings(group: Group): GroupStanding[] {
	const standingMap = new Map<string, GroupStanding>();
	for (const team of group.teams) {
		standingMap.set(team.code, {
			team,
			played: 0,
			wins: 0,
			draws: 0,
			losses: 0,
			goalsFor: 0,
			goalsAgainst: 0,
			points: 0,
		});
	}

	for (const m of group.matches) {
		if (!m.played) continue;
		const s1 = standingMap.get(m.team1.code);
		const s2 = standingMap.get(m.team2.code);
		if (!s1 || !s2) continue;

		s1.played++;
		s2.played++;
		s1.goalsFor += m.score1;
		s1.goalsAgainst += m.score2;
		s2.goalsFor += m.score2;
		s2.goalsAgainst += m.score1;

		if (m.score1 > m.score2) {
			s1.wins++;
			s1.points += 3;
			s2.losses++;
		} else if (m.score1 < m.score2) {
			s2.wins++;
			s2.points += 3;
			s1.losses++;
		} else {
			s1.draws++;
			s2.draws++;
			s1.points += 1;
			s2.points += 1;
		}
	}

	// 순위 정렬: 승점 → 골득실 → 다득점
	return Array.from(standingMap.values()).sort((a, b) => {
		if (b.points !== a.points) return b.points - a.points;
		const gdA = a.goalsFor - a.goalsAgainst;
		const gdB = b.goalsFor - b.goalsAgainst;
		if (gdB !== gdA) return gdB - gdA;
		return b.goalsFor - a.goalsFor;
	});
}

// 조별 리그 전체 시뮬레이션
export function simulateGroup(
	group: Group,
	modifiers?: Map<string, number>,
	formations?: Map<string, string>,
	selectedXI?: Map<string, Set<number>>,
	squadEdition: string | null = null,
): Group {
	const matches = group.matches.map((m) =>
		m.played
			? m
			: simulateGroupMatch(m, modifiers, formations, selectedXI, squadEdition),
	);
	const updated = { ...group, matches };
	const standings = recalcStandings(updated);
	return { ...updated, standings, played: true };
}

// 각 조 상위 2팀 교차 대진 (8조→16팀, 16조→32팀 등 조 개수 무관)
export function getGroupAdvancers32(groups: Group[]): Country[] {
	const advancers: Country[] = [];
	for (let i = 0; i < groups.length; i += 2) {
		const g1 = groups[i];
		const g2 = groups[i + 1];
		advancers.push(g1.standings[0].team);
		advancers.push(g2.standings[1].team);
		advancers.push(g2.standings[0].team);
		advancers.push(g1.standings[1].team);
	}
	return advancers;
}

// 48팀 대회: 3위 중 상위 8팀 코드 Set 반환
export function getWildcardThirds(groups: Group[]): Set<string> {
	const thirds: GroupStanding[] = [];
	for (const g of groups) {
		if (g.standings.length >= 3) {
			thirds.push(g.standings[2]);
		}
	}
	thirds.sort((a, b) => {
		if (b.points !== a.points) return b.points - a.points;
		const gdA = a.goalsFor - a.goalsAgainst;
		const gdB = b.goalsFor - b.goalsAgainst;
		if (gdB !== gdA) return gdB - gdA;
		return b.goalsFor - a.goalsFor;
	});
	return new Set(thirds.slice(0, 8).map((s) => s.team.code));
}

// 48팀 대회: 각 조 상위 2팀 + 3위 중 상위 8팀 = 32팀
export function getGroupAdvancers48(groups: Group[]): Country[] {
	const thirds: GroupStanding[] = [];

	for (const g of groups) {
		thirds.push(g.standings[2]);
	}

	// 3위 중 상위 8팀 (승점 → 골득실 → 다득점)
	thirds.sort((a, b) => {
		if (b.points !== a.points) return b.points - a.points;
		const gdA = a.goalsFor - a.goalsAgainst;
		const gdB = b.goalsFor - b.goalsAgainst;
		if (gdB !== gdA) return gdB - gdA;
		return b.goalsFor - a.goalsFor;
	});
	const best8thirds = thirds.slice(0, 8).map((s) => s.team);

	// 32강 대진: 1위 vs 와일드카드, 2위 vs 와일드카드 교차 배치
	const advancers: Country[] = [];
	for (let i = 0; i < 12; i += 2) {
		advancers.push(groups[i].standings[0].team);
		advancers.push(groups[i + 1].standings[1].team);
	}
	for (let i = 0; i < 12; i += 2) {
		advancers.push(groups[i + 1].standings[0].team);
		advancers.push(groups[i].standings[1].team);
	}
	// 와일드카드 8팀 추가
	for (let i = 0; i < best8thirds.length; i += 2) {
		advancers.push(best8thirds[i]);
		advancers.push(best8thirds[i + 1]);
	}
	return advancers;
}

export function getGroupAdvancers(
	groups: Group[],
	size: TournamentSize,
): Country[] {
	// 64팀(16조)·32팀(8조)은 각 조 상위 2팀 그대로 32/16강행, 48팀만 3위 와일드카드 필요
	return size === 48
		? getGroupAdvancers48(groups)
		: getGroupAdvancers32(groups);
}

// 토너먼트 매치 생성
export function createMatches(teams: Country[], roundPrefix: string): Match[] {
	const matches: Match[] = [];
	for (let i = 0; i < teams.length; i += 2) {
		matches.push({
			id: `${roundPrefix}-${i / 2}`,
			team1: teams[i],
			team2: teams[i + 1],
			score1: 0,
			score2: 0,
			winner: null,
			played: false,
		});
	}
	return matches;
}

// 토너먼트 단일 매치 시뮬레이션 (무승부 없음, 승부차기, 랭킹+modifier+포메이션 반영)
export function simulateMatch(
	match: Match,
	modifiers?: Map<string, number>,
	formations?: Map<string, string>,
	selectedXI?: Map<string, Set<number>>,
	squadEdition: string | null = null,
): Match {
	const [l1, l2] = expectedGoals(match.team1, match.team2, {
		modifiers,
		formations,
		selectedXI,
		squadEdition,
	});
	let [score1, score2] = realisticScore(l1, l2);

	// 동점이면 골 기대값이 큰 쪽이 약간 유리한 승부차기 (승률 35~65%)
	let penalties = false;
	if (score1 === score2) {
		penalties = true;
		const advantage = 0.5 + (0.15 * (l1 - l2)) / (l1 + l2);
		if (Math.random() < advantage) {
			score1 += 1;
		} else {
			score2 += 1;
		}
	}

	return {
		...match,
		score1,
		score2,
		winner: score1 > score2 ? match.team1 : match.team2,
		played: true,
		penalties,
	};
}

export function simulateRound(
	matches: Match[],
	modifiers?: Map<string, number>,
	formations?: Map<string, string>,
	selectedXI?: Map<string, Set<number>>,
	squadEdition: string | null = null,
): Match[] {
	return matches.map((m) =>
		m.played
			? m
			: simulateMatch(m, modifiers, formations, selectedXI, squadEdition),
	);
}

export function getWinners(matches: Match[]): Country[] {
	return matches
		.filter((m): m is Match & { winner: Country } => m.winner !== null)
		.map((m) => m.winner);
}

// 팀별 승률 계산 (조별 리그 + 토너먼트 전체)
export function calcTeamStats(
	groups: Group[],
	knockoutMatches: Match[],
): Map<string, TeamStats> {
	const stats = new Map<string, TeamStats>();

	const ensure = (code: string) => {
		if (!stats.has(code)) {
			stats.set(code, {
				played: 0,
				wins: 0,
				draws: 0,
				losses: 0,
				winRate: 0,
			});
		}
		return stats.get(code) as TeamStats;
	};

	for (const g of groups) {
		for (const m of g.matches) {
			if (!m.played) continue;
			const s1 = ensure(m.team1.code);
			const s2 = ensure(m.team2.code);
			s1.played++;
			s2.played++;
			if (m.score1 > m.score2) {
				s1.wins++;
				s2.losses++;
			} else if (m.score1 < m.score2) {
				s2.wins++;
				s1.losses++;
			} else {
				s1.draws++;
				s2.draws++;
			}
		}
	}

	for (const m of knockoutMatches) {
		if (!m.played) continue;
		const s1 = ensure(m.team1.code);
		const s2 = ensure(m.team2.code);
		s1.played++;
		s2.played++;
		if (m.winner?.code === m.team1.code) {
			s1.wins++;
			s2.losses++;
		} else {
			s2.wins++;
			s1.losses++;
		}
	}

	for (const s of stats.values()) {
		s.winRate = s.played > 0 ? Math.round((s.wins / s.played) * 100) : 0;
	}

	return stats;
}
