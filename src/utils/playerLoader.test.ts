import { describe, expect, test } from "bun:test";
import {
	getHistoricTeam,
	HISTORIC_SQUAD_EDITIONS,
} from "../data/historicSquads";
import { ALL_PRESETS } from "../data/presets";
import { getCoach, getSquad, hasRealPlayers } from "./playerLoader";

describe("당시 월드컵 명단", () => {
	test("2002~2022 프리셋에 명단이 있다", () => {
		expect(HISTORIC_SQUAD_EDITIONS.sort()).toEqual([
			"2002",
			"2006",
			"2010",
			"2014",
			"2018",
			"2022",
		]);
	});

	for (const edition of HISTORIC_SQUAD_EDITIONS) {
		const preset = ALL_PRESETS.find((p) => p.id === edition);
		test(`${edition}: 32팀 모두 감독과 명단(23명, 2022 은 26명 이하)이 있다`, () => {
			expect(preset).toBeDefined();
			const teams = preset?.groups.flatMap((g) => g.teams) ?? [];
			expect(teams).toHaveLength(32);
			const maxSize = edition === "2022" ? 26 : 23;
			for (const team of teams) {
				const h = getHistoricTeam(edition, team.code);
				expect(h?.coach).toBeTruthy();
				expect(h?.players.length).toBeGreaterThanOrEqual(23);
				expect(h?.players.length).toBeLessThanOrEqual(maxSize);
				// 2022 스위스·이란·튀니지는 골키퍼 4명을 등록했다
				const gk = h?.players.filter((p) => p.pos === "GK").length ?? 0;
				expect(gk).toBeGreaterThanOrEqual(3);
				expect(gk).toBeLessThanOrEqual(edition === "2022" ? 4 : 3);
				expect(hasRealPlayers(team.code, edition)).toBe(true);
			}
		});
	}

	test("2002 한국: 히딩크 감독과 당시 선수로 스쿼드를 꾸린다", () => {
		const korea = ALL_PRESETS.find((p) => p.id === "2002")!
			.groups.flatMap((g) => g.teams)
			.find((t) => t.code === "KR")!;
		expect(getCoach("KR", "2002")).toBe("Guus Hiddink");
		const squad = getSquad(korea, "2002");
		expect(squad).toHaveLength(23);
		const names = squad.map((p) => p.name);
		expect(names).toContain("Hong Myung-bo");
		expect(names).toContain("Park Ji-sung");
		expect(names).toContain("Ahn Jung-hwan");
		// 선수 id(등번호)는 스쿼드 안에서 겹치지 않는다
		expect(new Set(squad.map((p) => p.id)).size).toBe(23);
		// 프리셋이 아니면 현재 명단을 쓰고 감독 정보는 없다
		expect(getCoach("KR", null)).toBeUndefined();
		expect(getSquad(korea, null).map((p) => p.name)).not.toContain(
			"Hong Myung-bo",
		);
	});

	test("2022 아르헨티나: 스칼로니 감독, 메시 포함", () => {
		const argentina = ALL_PRESETS.find((p) => p.id === "2022")!
			.groups.flatMap((g) => g.teams)
			.find((t) => t.code === "AR")!;
		expect(getCoach("AR", "2022")).toBe("Lionel Scaloni");
		expect(getSquad(argentina, "2022").map((p) => p.name)).toContain(
			"Lionel Messi",
		);
	});
});
