/**
 * 2002~2022 월드컵 본선 명단과 감독을 영어 위키백과에서 가져오는 스크립트
 *
 * "{year} FIFA World Cup squads" 문서의 위키텍스트를 받아
 * 팀(=== 국가 ===)마다 감독 줄과 선수 틀(nat fs player 등)을 읽는다.
 * 결과는 src/data/historicSquads/{year}.json 에 국가 코드별로 저장한다.
 *
 * 실행: bun scripts/fetchHistoricSquads.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ALL_COUNTRIES } from "../src/data/countries";
import { ALL_PRESETS } from "../src/data/presets";

const YEARS = ["2002", "2006", "2010", "2014", "2018", "2022"];
const OUTPUT_DIR = resolve(import.meta.dir, "../src/data/historicSquads");

// 위키백과 팀 이름 → countries.ts 국가 코드 (이름이 다른 경우만)
const NAME_TO_CODE: Record<string, string> = {
	"United States": "US",
	"Republic of Ireland": "IE",
	"Serbia and Montenegro": "RS",
	"China PR": "CN",
	China: "CN",
	"Korea Republic": "KR",
	"Korea DPR": "KP",
	"Bosnia and Herzegovina": "BA",
	"Côte d'Ivoire": "CI",
	Turkey: "TR",
};

type Pos = "GK" | "DF" | "MF" | "FW";

interface HistoricPlayer {
	no: number;
	pos: Pos;
	name: string;
	age: number;
	/** 대회 직전까지 A매치 출전 수 (능력치 순서에 쓴다) */
	caps: number;
}

interface HistoricTeam {
	coach: string;
	players: HistoricPlayer[];
}

function codeOf(teamName: string): string | undefined {
	if (NAME_TO_CODE[teamName]) return NAME_TO_CODE[teamName];
	return ALL_COUNTRIES.find((c) => c.name === teamName)?.code;
}

// 최상위 | 로 틀 인자를 나눈다 ({{ }}, [[ ]] 안의 | 는 무시)
function splitParams(body: string): string[] {
	const parts: string[] = [];
	let depthT = 0;
	let depthL = 0;
	let cur = "";
	for (let i = 0; i < body.length; i++) {
		const two = body.slice(i, i + 2);
		if (two === "{{") {
			depthT++;
			cur += two;
			i++;
		} else if (two === "}}") {
			depthT--;
			cur += two;
			i++;
		} else if (two === "[[") {
			depthL++;
			cur += two;
			i++;
		} else if (two === "]]") {
			depthL--;
			cur += two;
			i++;
		} else if (body[i] === "|" && depthT === 0 && depthL === 0) {
			parts.push(cur);
			cur = "";
		} else {
			cur += body[i];
		}
	}
	parts.push(cur);
	return parts;
}

function namedParams(body: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const p of splitParams(body).slice(1)) {
		const eq = p.indexOf("=");
		if (eq < 0) continue;
		out[p.slice(0, eq).trim()] = p.slice(eq + 1).trim();
	}
	return out;
}

function stripRefs(wiki: string): string {
	return wiki
		.replace(/<ref[^>]*\/>/g, "")
		.replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "");
}

// [[문서|표시]] → 표시, [[문서]] → 문서, 틀·각주 제거
function plainText(wiki: string): string {
	return stripRefs(wiki)
		.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
		.replace(/\[\[([^\]]*)\]\]/g, "$1")
		.replace(/\{\{[^{}]*\}\}/g, "")
		.replace(/'''?/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

function playerName(raw: string): string {
	// 주장 표시 "([[Captain (association football)|c]])" 제거
	const noCaptain = raw.replace(/\(\s*\[\[Captain[^\]]*\]\]\s*\)/gi, "");
	return plainText(noCaptain)
		.replace(/\(\s*c(aptain)?\s*\)/gi, "")
		.trim();
}

// {{birth date and age2|기준 y|m|d|생년 y|m|d|df=y}} → 대회 시작일 기준 나이
function ageFrom(raw: string): number {
	const m = raw.match(/\{\{\s*birth date and age2\s*\|([^}]*)\}\}/i);
	if (!m) return 0;
	const nums = m[1]
		.split("|")
		.map((s) => s.trim())
		.filter((s) => /^\d+$/.test(s))
		.map(Number);
	if (nums.length < 6) return 0;
	const [ry, rm, rd, by, bm, bd] = nums;
	let age = ry - by;
	if (rm < bm || (rm === bm && rd < bd)) age--;
	return age;
}

const COACH_RE = /^(head coach(es)?|coach(es)?|manager(s)?)\s*:\s*(.*)$/i;
const PLAYER_RE =
	/^\{\{\s*(nat fs (g )?player|national football squad player)\s*\|/i;

function parseEdition(wiki: string): Record<string, HistoricTeam> {
	const teams: Record<string, HistoricTeam> = {};
	let current: { name: string; team: HistoricTeam } | null = null;
	let coachPending = false;

	const flush = () => {
		if (current && current.team.players.length > 0) {
			const code = codeOf(current.name);
			if (!code) throw new Error(`국가 코드를 찾을 수 없음: ${current.name}`);
			teams[code] = current.team;
		}
		current = null;
	};

	for (const line of wiki.split("\n")) {
		const section = line.match(/^===\s*([^=]+?)\s*===\s*$/);
		if (section) {
			flush();
			current = { name: section[1], team: { coach: "", players: [] } };
			coachPending = false;
			continue;
		}
		if (/^==[^=]/.test(line)) {
			flush();
			continue;
		}
		if (!current) continue;

		// 감독 이름이 다음 줄로 넘어간 경우 (2010 그리스: "Coach: {{flagicon|GER}}")
		const coach = line.match(COACH_RE);
		if (!current.team.coach && (coach || coachPending)) {
			// 각주 안의 링크(출처 매체 등)는 감독이 아니므로 먼저 지운다
			const text = stripRefs(coach ? coach[5] : line);
			const links = [...text.matchAll(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g)]
				.map((l) => (l[2] ?? l[1]).trim())
				.filter((n) => n.length > 0);
			current.team.coach =
				links.length > 0 ? links.join(" & ") : plainText(text);
			coachPending = !current.team.coach;
			continue;
		}

		if (PLAYER_RE.test(line)) {
			const body = line.trim().replace(/^\{\{/, "").replace(/\}\}$/, "");
			const p = namedParams(body);
			const pos = p.pos?.toUpperCase() as Pos;
			if (!["GK", "DF", "MF", "FW"].includes(pos)) {
				throw new Error(`알 수 없는 포지션 ${p.pos} (${current.name})`);
			}
			current.team.players.push({
				no: Number(p.no),
				pos,
				name: playerName(p.name ?? ""),
				age: ageFrom(p.age ?? ""),
				caps: Number.parseInt(plainText(p.caps ?? ""), 10) || 0,
			});
		}
	}
	flush();
	return teams;
}

function validate(year: string, teams: Record<string, HistoricTeam>) {
	const preset = ALL_PRESETS.find((p) => p.id === year);
	if (!preset) throw new Error(`프리셋 없음: ${year}`);
	const expected = preset.groups.flatMap((g) => g.teams.map((t) => t.code));
	const missing = expected.filter((c) => !teams[c]);
	const extra = Object.keys(teams).filter((c) => !expected.includes(c));
	if (missing.length || extra.length) {
		throw new Error(
			`${year}: 프리셋과 팀이 다름 (없음: ${missing.join(",")} / 추가: ${extra.join(",")})`,
		);
	}
	for (const [code, team] of Object.entries(teams)) {
		if (!team.coach) throw new Error(`${year} ${code}: 감독 없음`);
		const nos = new Set(team.players.map((p) => p.no));
		if (nos.size !== team.players.length || nos.has(Number.NaN)) {
			throw new Error(`${year} ${code}: 등번호 중복 또는 누락`);
		}
		for (const p of team.players) {
			if (!p.name || p.age < 15 || p.age > 45) {
				throw new Error(`${year} ${code}: 선수 정보 이상 ${JSON.stringify(p)}`);
			}
		}
	}
}

mkdirSync(OUTPUT_DIR, { recursive: true });

for (const year of YEARS) {
	const url = `https://en.wikipedia.org/w/index.php?title=${year}_FIFA_World_Cup_squads&action=raw`;
	const res = await fetch(url, { headers: { "User-Agent": "wc-squad-fetch/1.0" } });
	if (!res.ok) throw new Error(`${year}: HTTP ${res.status}`);
	const teams = parseEdition(await res.text());
	validate(year, teams);

	const sorted = Object.fromEntries(
		Object.entries(teams).sort(([a], [b]) => a.localeCompare(b)),
	);
	writeFileSync(
		resolve(OUTPUT_DIR, `${year}.json`),
		`${JSON.stringify(sorted, null, "\t")}\n`,
	);
	const players = Object.values(teams).reduce((s, t) => s + t.players.length, 0);
	console.log(`✅ ${year}: ${Object.keys(teams).length}팀, 선수 ${players}명`);
}
