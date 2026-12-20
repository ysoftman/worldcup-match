import { describe, expect, test } from "bun:test";
import { ALL_COUNTRIES } from "../data/countries";
import { ALL_PRESETS } from "../data/presets";
import type { GroupMatch, Match } from "../types";
import {
	expectedGoals,
	isRealisticScore,
	MAX_BOTH_SCORING_TOTAL,
	MAX_LOSER_GOALS,
	MAX_TOTAL_GOALS,
	realisticScore,
	simulateGroupMatch,
	simulateMatch,
} from "./tournament";

// 테스트용 시드 난수
function seeded(seed: number) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const byCode = (code: string) => {
	const c = ALL_COUNTRIES.find((x) => x.code === code);
	if (!c) throw new Error(code);
	return c;
};

const groupMatch = (a: string, b: string): GroupMatch => ({
	id: "t",
	team1: byCode(a),
	team2: byCode(b),
	score1: 0,
	score2: 0,
	played: false,
});

describe("점수 현실성", () => {
	test("7:5, 5:3, 4:4 같은 점수는 나오지 않는다", () => {
		for (const [a, b] of [
			[7, 5],
			[5, 3],
			[4, 4],
			[6, 3],
			[9, 0],
		]) {
			expect(isRealisticScore(a, b)).toBe(false);
			expect(isRealisticScore(b, a)).toBe(false);
		}
		// 실제 월드컵에서 나온 점수 (8:0 사우디, 7:1 브라질, 4:3 아르헨티나, 3:3)
		for (const [a, b] of [
			[8, 0],
			[7, 1],
			[6, 2],
			[4, 3],
			[3, 3],
			[0, 0],
		]) {
			expect(isRealisticScore(a, b)).toBe(true);
		}
	});

	test("진 팀은 3골 이하, 한 경기 합계는 8골 이하", () => {
		const rand = seeded(7);
		// 기대값이 큰 극단적인 경우까지 포함
		const pairs: [number, number][] = [
			[3.2, 3.2],
			[3.2, 0.15],
			[2.5, 2.5],
			[1.3, 1.3],
			[0.15, 0.15],
		];
		for (const [l1, l2] of pairs) {
			for (let i = 0; i < 5000; i++) {
				const [s1, s2] = realisticScore(l1, l2, rand);
				expect(Math.min(s1, s2)).toBeLessThanOrEqual(MAX_LOSER_GOALS);
				expect(s1 + s2).toBeLessThanOrEqual(MAX_TOTAL_GOALS);
				if (Math.min(s1, s2) >= 3) {
					expect(s1 + s2).toBeLessThanOrEqual(MAX_BOTH_SCORING_TOTAL);
				}
			}
		}
	});

	test("월드컵 본선 팀끼리 평균 합계 득점이 실제(약 2.6골)와 비슷하다", () => {
		const teams = ALL_PRESETS.find((p) => p.id === "2022")!.groups.flatMap(
			(g) => g.teams,
		);
		let goals = 0;
		let matches = 0;
		let draws = 0;
		for (let r = 0; r < 20; r++) {
			for (let i = 0; i < teams.length; i++) {
				for (let j = i + 1; j < teams.length; j++) {
					const m = simulateGroupMatch(
						groupMatch(teams[i].code, teams[j].code),
					);
					goals += m.score1 + m.score2;
					if (m.score1 === m.score2) draws++;
					matches++;
				}
			}
		}
		const avg = goals / matches;
		expect(avg).toBeGreaterThan(2.2);
		expect(avg).toBeLessThan(3.2);
		// 실제 월드컵 조별리그 무승부 비율은 약 20~25%
		expect(draws / matches).toBeGreaterThan(0.15);
		expect(draws / matches).toBeLessThan(0.35);
	});

	test("랭킹이 높은 팀이 더 많은 골을 기대한다", () => {
		const [strong, weak] = expectedGoals(byCode("FR"), byCode("SM"));
		expect(strong).toBeGreaterThan(weak);
		const [a, b] = expectedGoals(byCode("BR"), byCode("AR"));
		// 비슷한 강팀끼리는 둘 다 2골을 넘지 않는다
		expect(Math.max(a, b)).toBeLessThan(2);
	});

	test("토너먼트는 무승부 없이 승자가 정해진다", () => {
		for (let i = 0; i < 500; i++) {
			const match: Match = {
				id: "k",
				team1: byCode("KR"),
				team2: byCode("JP"),
				score1: 0,
				score2: 0,
				winner: null,
				played: false,
			};
			const m = simulateMatch(match);
			expect(m.score1).not.toBe(m.score2);
			expect(m.winner).not.toBeNull();
		}
	});
});
