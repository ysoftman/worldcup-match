import type { Country } from "../data/countries";
import { getHistoricTeam } from "../data/historicSquads";
import { getNamePool } from "../data/playerNames";
import playersMap from "../data/players";
import type { Player, Position } from "../types";
import {
	attachRatings,
	generateOverall,
	generatePhysical,
	generateStats,
	hashCode,
	mulberry32,
	type RawPlayer,
	randInt,
	teamBaseRating,
} from "./playerRating";

const squadCache = new Map<string, Player[]>();

// 포지션 분배: GK 3, DEF 8, MID 8, FWD 7 = 26명
const POSITION_DIST: Position[] = [
	"GK",
	"GK",
	"GK",
	"DEF",
	"DEF",
	"DEF",
	"DEF",
	"DEF",
	"DEF",
	"DEF",
	"DEF",
	"MID",
	"MID",
	"MID",
	"MID",
	"MID",
	"MID",
	"MID",
	"MID",
	"FWD",
	"FWD",
	"FWD",
	"FWD",
	"FWD",
	"FWD",
	"FWD",
];

// fallback: 가상 선수 26명 생성
function generateFallbackSquad(country: Country): Player[] {
	const rng = mulberry32(hashCode(country.code));
	const base = teamBaseRating(country.rank);
	const namePool = getNamePool(country.code, country.conf);
	const usedNames = new Set<string>();
	const players: Player[] = [];

	for (let i = 0; i < 26; i++) {
		const position = POSITION_DIST[i];

		// 이름 생성 (중복 방지)
		let name: string;
		let attempts = 0;
		do {
			const first = namePool.first[Math.floor(rng() * namePool.first.length)];
			const last = namePool.last[Math.floor(rng() * namePool.last.length)];
			name = `${first[0]}. ${last}`;
			attempts++;
		} while (usedNames.has(name) && attempts < 50);
		usedNames.add(name);

		const overall = generateOverall(rng, base, i);
		const stats = generateStats(rng, overall, position);
		const phys = generatePhysical(rng, position);

		players.push({
			id: i + 1,
			name,
			position,
			age: randInt(rng, 20, 35),
			number: i < 23 ? i + 1 : randInt(rng, 24, 99),
			height: phys.height,
			weight: phys.weight,
			overall,
			...stats,
		});
	}

	// overall 내림차순 정렬
	players.sort((a, b) => b.overall - a.overall);
	return players;
}

const HISTORIC_POSITION: Record<string, string> = {
	GK: "Goalkeeper",
	DF: "Defender",
	MF: "Midfielder",
	FW: "Attacker",
};

// 당시 월드컵 명단 → RawPlayer. A매치 출전이 많은 선수부터 놓아
// attachRatings 가 포지션마다 앞 선수에게 높은 능력치를 주게 한다.
function historicRawPlayers(edition: string, code: string): RawPlayer[] {
	const team = getHistoricTeam(edition, code);
	if (!team) return [];
	return [...team.players]
		.sort((a, b) => b.caps - a.caps || a.no - b.no)
		.map((p) => ({
			id: p.no,
			name: p.name,
			position: HISTORIC_POSITION[p.pos],
			age: p.age,
			number: p.no,
		}));
}

/**
 * 국가 스쿼드. edition 에 2002~2022 프리셋 id 를 주면 그 대회 실제 명단을,
 * 없으면 현재 명단(API-Football)을, 그것도 없으면 가상 선수를 쓴다.
 */
export function getSquad(
	country: Country,
	edition: string | null = null,
): Player[] {
	const historic = edition ? historicRawPlayers(edition, country.code) : [];
	const key = historic.length > 0 ? `${edition}:${country.code}` : country.code;
	const cached = squadCache.get(key);
	if (cached) return cached;

	// 당시 명단 → API-Football(worldcup) → fallback 가상 선수 생성
	const wcPlayers = playersMap[country.code];
	let squad: Player[];

	if (historic.length > 0) {
		squad = attachRatings(historic, country);
	} else if (wcPlayers && wcPlayers.length > 0) {
		squad = attachRatings(wcPlayers, country);
	} else {
		squad = generateFallbackSquad(country);
	}

	squadCache.set(key, squad);
	return squad;
}

// 실제 선수 데이터가 있는 국가인지 확인
export function hasRealPlayers(
	countryCode: string,
	edition: string | null = null,
): boolean {
	if (getHistoricTeam(edition, countryCode)) return true;
	const wc = playersMap[countryCode];
	return !!wc && wc.length > 0;
}

/** 당시 감독 이름 (2002~2022 프리셋만, 없으면 undefined) */
export function getCoach(
	countryCode: string,
	edition: string | null = null,
): string | undefined {
	return getHistoricTeam(edition, countryCode)?.coach;
}

// 포메이션에 맞는 최적 11명 자동 선택
export function autoSelectXI(
	squad: Player[],
	formationId: string,
): Set<number> {
	// 포메이션 파싱 (e.g., "4-3-3" → DEF:4, MID:3, FWD:3)
	const parts = formationId.split("-").map(Number);
	const needs: Record<Position, number> = { GK: 1, DEF: 0, MID: 0, FWD: 0 };

	if (parts.length === 3) {
		needs.DEF = parts[0];
		needs.MID = parts[1];
		needs.FWD = parts[2];
	} else if (parts.length === 4) {
		// e.g., "4-2-3-1" → DEF:4, MID:2+3=5, FWD:1
		needs.DEF = parts[0];
		needs.MID = parts[1] + parts[2];
		needs.FWD = parts[3];
	}

	const selected = new Set<number>();
	const byPosition: Record<Position, Player[]> = {
		GK: [],
		DEF: [],
		MID: [],
		FWD: [],
	};

	for (const p of squad) {
		byPosition[p.position].push(p);
	}

	// 각 포지션에서 랜덤으로 선택 (Fisher-Yates shuffle)
	for (const pos of ["GK", "DEF", "MID", "FWD"] as Position[]) {
		const pool = [...byPosition[pos]];
		for (let i = pool.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[pool[i], pool[j]] = [pool[j], pool[i]];
		}
		const count = needs[pos];
		for (let i = 0; i < count && i < pool.length; i++) {
			selected.add(pool[i].id);
		}
	}

	// 11명 미달 시 남은 선수 중 랜덤으로 보충
	if (selected.size < 11) {
		const remaining = squad.filter((p) => !selected.has(p.id));
		for (let i = remaining.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[remaining[i], remaining[j]] = [remaining[j], remaining[i]];
		}
		for (const p of remaining) {
			if (selected.size >= 11) break;
			selected.add(p.id);
		}
	}

	return selected;
}
