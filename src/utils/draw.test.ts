import { describe, expect, test } from "bun:test";
import { DRAW_EDITIONS, getDrawEdition } from "../data/drawEditions";
import { ALL_PRESETS } from "../data/presets";
import {
	buildPots,
	type DrawTeam,
	outOfConfTeams,
	ruleViolation,
	runDraw,
	toPresetGroups,
} from "./draw";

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

const codesOf = (teams: DrawTeam[]) => teams.map((t) => t.country.code).sort();

// 실제 추첨 포트 (2006·2010 은 2·3·4포트가 대륙별, 2018·2022 는 모두 랭킹).
// 추첨으로 포트를 옮긴 팀이 있는 2002·2014 는 아래 OVERFLOW_POTS 에서 확인한다.
const ACTUAL_POTS: Record<string, string[][]> = {
	"2006": [
		["DE", "BR", "GB-ENG", "ES", "MX", "FR", "IT", "AR"],
		["PY", "TN", "EC", "CI", "AU", "GH", "AO", "TG"],
		["NL", "SE", "HR", "CZ", "PT", "PL", "CH", "UA"],
		["US", "KR", "JP", "CR", "SA", "IR", "TT", "RS"],
	],
	"2010": [
		["ZA", "BR", "ES", "NL", "IT", "DE", "AR", "GB-ENG"],
		["AU", "JP", "KP", "KR", "HN", "MX", "US", "NZ"],
		["DZ", "CM", "CI", "GH", "NG", "CL", "PY", "UY"],
		["DK", "FR", "GR", "PT", "RS", "SK", "SI", "CH"],
	],
	"2018": [
		["RU", "DE", "BR", "PT", "AR", "BE", "PL", "FR"],
		["ES", "PE", "CH", "GB-ENG", "CO", "MX", "UY", "HR"],
		["DK", "IS", "CR", "SE", "TN", "EG", "SN", "IR"],
		["RS", "NG", "AU", "JP", "MA", "PA", "KR", "SA"],
	],
	"2022": [
		["QA", "BR", "BE", "FR", "AR", "GB-ENG", "ES", "PT"],
		["MX", "NL", "DK", "DE", "UY", "CH", "US", "HR"],
		["SN", "IR", "JP", "MA", "RS", "PL", "KR", "TN"],
		["CM", "CA", "EC", "SA", "GH", "GB-WLS", "CR", "AU"],
	],
};

describe("buildPots", () => {
	for (const edition of DRAW_EDITIONS) {
		test(`${edition.presetId}: 8팀씩 4포트, 개최국 1포트`, () => {
			const pots = buildPots(edition);
			expect(pots.map((p) => p.length)).toEqual([8, 8, 8, 8]);
			for (const host of edition.hosts) {
				expect(codesOf(pots[0])).toContain(host);
			}
			for (const code of edition.pot4Forced ?? []) {
				expect(codesOf(pots[3])).toContain(code);
			}
			// 개최국·4포트 강제 팀을 빼면 앞 포트의 랭킹이 뒤 포트보다 높다
			const normal = (pot: DrawTeam[]) =>
				pot.filter(
					(t) =>
						!edition.hosts.includes(t.country.code) &&
						!(edition.pot4Forced ?? []).includes(t.country.code),
				);
			// 대륙별 포트 대회는 1포트만, 시드를 따로 정한 대회는 아무 포트도 랭킹순이 아니다
			const rankedPots = edition.seeds ? 0 : edition.confPots ? 1 : 3;
			for (let p = 0; p < rankedPots; p++) {
				const worst = Math.max(...normal(pots[p]).map((t) => t.rank));
				const best = Math.min(
					...pots
						.slice(p + 1)
						.flatMap(normal)
						.map((t) => t.rank),
				);
				expect(worst).toBeLessThanOrEqual(best);
			}
		});

		test(`${edition.presetId}: 32팀이 실제 프리셋 팀과 같다`, () => {
			const preset = ALL_PRESETS.find((p) => p.id === edition.presetId);
			expect(preset).toBeDefined();
			const presetCodes = (preset?.groups ?? [])
				.flatMap((g) => g.teams.map((t) => t.code))
				.sort();
			expect(
				buildPots(edition)
					.flat()
					.map((t) => t.country.code)
					.sort(),
			).toEqual(presetCodes);
		});
	}

	for (const [id, actual] of Object.entries(ACTUAL_POTS)) {
		test(`${id}: 실제 포트와 같다`, () => {
			const edition = getDrawEdition(id);
			if (!edition) throw new Error(id);
			const pots = buildPots(edition);
			pots.forEach((pot, i) => {
				expect(codesOf(pot)).toEqual([...actual[i]].sort());
			});
		});
	}

	test("2006: 호주는 오세아니아", () => {
		const edition = getDrawEdition("2006");
		if (!edition) throw new Error("2006");
		const au = buildPots(edition)
			.flat()
			.find((t) => t.country.code === "AU");
		expect(au?.conf).toBe("OFC");
	});

	// 유럽 팀이 많아 넘치는 팀을 추첨으로 다른 포트에 옮긴 대회
	const OVERFLOW_POTS: Record<
		string,
		{ pots: string[][]; from: number; to: number }
	> = {
		"2002": {
			pots: [
				["FR", "KR", "JP", "BR", "AR", "IT", "DE", "ES"],
				[
					...["BE", "HR", "DK", "GB-ENG", "PL", "PT"],
					...["IE", "RU", "SI", "SE", "TR"],
				],
				["CN", "EC", "PY", "SA", "UY"],
				["CM", "CR", "MX", "NG", "SN", "ZA", "TN", "US"],
			],
			from: 1,
			to: 2,
		},
		"2014": {
			pots: [
				["BR", "ES", "DE", "AR", "CO", "BE", "UY", "CH"],
				["DZ", "CM", "CI", "GH", "NG", "CL", "EC"],
				["AU", "IR", "JP", "KR", "CR", "HN", "MX", "US"],
				["BA", "HR", "GB-ENG", "FR", "GR", "IT", "NL", "PT", "RU"],
			],
			from: 3,
			to: 1,
		},
	};
	for (const [id, { pots: actual, from, to }] of Object.entries(
		OVERFLOW_POTS,
	)) {
		test(`${id}: 실제 포트와 같고 넘치는 유럽 팀은 추첨으로 옮긴다`, () => {
			const edition = getDrawEdition(id);
			if (!edition) throw new Error(id);
			const everMoved = new Set<string>();
			for (let seed = 1; seed <= 200; seed++) {
				const pots = buildPots(edition, seeded(seed));
				const moved = codesOf(outOfConfTeams(edition, pots));
				expect(moved.length).toBe(actual[from].length - 8);
				for (const code of moved) {
					expect(actual[from]).toContain(code);
					everMoved.add(code);
				}
				pots.forEach((pot, i) => {
					let expected = actual[i];
					if (i === from) expected = expected.filter((c) => !moved.includes(c));
					if (i === to) expected = [...expected, ...moved];
					expect(codesOf(pot)).toEqual([...expected].sort());
				});
			}
			// 랭킹이 아니라 추첨이므로 어느 팀이든 옮겨질 수 있다
			expect([...everMoved].sort()).toEqual([...actual[from]].sort());
		});
	}

	test("outOfConfTeams: 2006 은 세르비아, 랭킹 포트 대회는 없음", () => {
		for (const [id, expected] of [
			["2006", ["RS"]],
			["2010", []],
			["2018", []],
			["2022", []],
		] as const) {
			const edition = getDrawEdition(id);
			if (!edition) throw new Error(id);
			expect(codesOf(outOfConfTeams(edition, buildPots(edition)))).toEqual([
				...expected,
			]);
		}
	});
});

describe("runDraw", () => {
	const RUNS = 150;
	for (const edition of DRAW_EDITIONS) {
		test(`${edition.presetId}: ${RUNS}번 추첨해도 규칙을 지키고 막히지 않는다`, () => {
			for (let seed = 1; seed <= RUNS; seed++) {
				const { groups, steps } = runDraw(edition, seeded(seed));

				// 32팀 한 번씩
				const all = groups.flat().map((t) => t.country.code);
				expect(new Set(all).size).toBe(32);
				expect(steps.length).toBe(32);

				for (const g of groups) {
					// 포트별 1팀, 자리 = 포트
					expect(g.map((t) => t.pot)).toEqual([0, 1, 2, 3]);
					const uefa = g.filter((t) => t.conf === "UEFA").length;
					expect(uefa).toBeGreaterThanOrEqual(1);
					expect(uefa).toBeLessThanOrEqual(2);
					const others = g.filter((t) => t.conf !== "UEFA").map((t) => t.conf);
					expect(new Set(others).size).toBe(others.length);
				}

				// 고정 자리
				for (const f of edition.fixed) {
					expect(groups[f.group].map((t) => t.country.code)).toContain(f.code);
				}
			}
		});
	}

	test("건너뛴 조 기록이 그 시점의 실제 상태와 맞는다", () => {
		for (const edition of DRAW_EDITIONS) {
			for (let seed = 1; seed <= 30; seed++) {
				const { steps } = runDraw(edition, seeded(seed));
				const board: (DrawTeam | null)[][] = Array.from({ length: 8 }, () =>
					Array<DrawTeam | null>(4).fill(null),
				);
				for (const step of steps) {
					const skippedGroups = step.skipped.map((s) => s.group);
					if (step.fixed) {
						expect(step.skipped).toEqual([]);
						board[step.group][step.slot] = step.team;
						continue;
					}
					for (let gi = 0; gi < step.group; gi++) {
						const open = board[gi][step.slot] === null;
						// 빈 자리가 있던 앞 조는 모두 건너뛴 기록이 있어야 한다
						expect(skippedGroups.includes(gi)).toBe(open);
					}
					for (const s of step.skipped) {
						const violation = ruleViolation(board[s.group], step.team);
						if (s.reason === "deadEnd") expect(violation).toBeNull();
						else expect(violation).toBe(s.reason);
					}
					board[step.group][step.slot] = step.team;
				}
			}
		}
	});

	test("toPresetGroups: A~H조, 4팀씩", () => {
		const edition = getDrawEdition("2022");
		if (!edition) throw new Error("2022");
		const presetGroups = toPresetGroups(runDraw(edition, seeded(7)).groups);
		expect(presetGroups.map((g) => g.name)).toEqual([
			"A조",
			"B조",
			"C조",
			"D조",
			"E조",
			"F조",
			"G조",
			"H조",
		]);
		expect(presetGroups[0].teams[0].code).toBe("QA");
		for (const g of presetGroups) expect(g.teams.length).toBe(4);
	});
});
