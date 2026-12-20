import { describe, expect, test } from "bun:test";
import { DRAW_EDITIONS, getDrawEdition } from "../data/drawEditions";
import { ALL_PRESETS } from "../data/presets";
import {
	buildPots,
	type DrawTeam,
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

// 실제 추첨 포트 (2018·2022 는 당시 랭킹 포트였으므로 계산 결과와 같아야 한다)
const ACTUAL_POTS: Record<string, string[][]> = {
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
			for (let p = 0; p < 3; p++) {
				const worst = Math.max(...normal(pots[p]).map((t) => t.rank));
				const best = Math.min(...normal(pots[p + 1]).map((t) => t.rank));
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

	test("2002: 1포트에 포르투갈, 독일은 2포트", () => {
		const edition = getDrawEdition("2002");
		if (!edition) throw new Error("2002");
		const pots = buildPots(edition);
		expect(codesOf(pots[0])).toContain("PT");
		expect(codesOf(pots[1])).toContain("DE");
	});

	test("2006: 체코·네덜란드 1포트, 호주는 오세아니아", () => {
		const edition = getDrawEdition("2006");
		if (!edition) throw new Error("2006");
		const pots = buildPots(edition);
		expect(codesOf(pots[0])).toEqual(
			["AR", "BR", "CZ", "DE", "ES", "FR", "MX", "NL"].sort(),
		);
		const au = pots.flat().find((t) => t.country.code === "AU");
		expect(au?.conf).toBe("OFC");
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
