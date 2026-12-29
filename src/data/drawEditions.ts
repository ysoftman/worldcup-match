import type { Confederation } from "./countries";

/** 미리 정해진 자리 (개최국·직전 우승국) */
export interface FixedSlot {
	code: string;
	/** 0 = A조 ... 7 = H조 */
	group: number;
	role: "host" | "holder";
}

/**
 * 조 추첨을 다시 할 수 있는 대회 (32팀, 8조).
 * 1포트: 개최국 + 랭킹 상위 (seeds 가 있으면 그 팀들).
 * 2·3·4포트: 2018년부터는 랭킹 순으로 8팀씩, 2014년까지는 대륙별 (confPots).
 */
export interface DrawEdition {
	/** presets.ts 의 프리셋 id */
	presetId: string;
	/** 포트를 나눈 FIFA 랭킹 발표 시점 (YYYY-MM) */
	rankingDate: string;
	/** 본선 32팀 국가 코드 → 당시 FIFA 랭킹 순위 */
	ranks: Record<string, number>;
	/** 랭킹과 상관없이 1포트 */
	hosts: string[];
	/** 1포트를 랭킹만으로 정하지 않은 대회의 시드 (개최국 제외) */
	seeds?: string[];
	/** 랭킹·대륙과 상관없이 4포트 */
	pot4Forced?: string[];
	/** 2·3·4포트에 들어가는 대륙 (1포트를 뺀 나머지 팀을 대륙별로 나눈 대회) */
	confPots?: [Confederation[], Confederation[], Confederation[]];
	/** 8팀을 넘는 포트에서 넘치는 만큼 추첨으로 뽑아 다른 포트로 옮긴다 (0 = 1포트) */
	overflow?: { from: number; to: number };
	fixed: FixedSlot[];
	/** 당시 소속이 지금과 다른 팀 */
	confOverride?: Record<string, Confederation>;
}

// 랭킹 출처: 영어 위키백과 각 대회 seeding 문서 (2002·2006 은 해당 월 Rk 열),
// 2022 플레이오프 승자 3팀은 2022 조별 문서의 March 2022 열.

/** 2002 한일 — 랭킹은 2001년 11월, 2·3·4포트는 대륙별 */
const EDITION_2002: DrawEdition = {
	presetId: "2002",
	rankingDate: "2001-11",
	ranks: {
		FR: 1,
		AR: 2,
		BR: 3,
		PT: 4,
		IT: 6,
		ES: 7,
		MX: 9,
		"GB-ENG": 10,
		DE: 11,
		PY: 14,
		SE: 16,
		DK: 17,
		IE: 18,
		HR: 19,
		BE: 20,
		US: 20,
		RU: 22,
		TR: 23,
		UY: 24,
		SI: 27,
		TN: 28,
		SA: 30,
		CR: 31,
		PL: 33,
		ZA: 34,
		JP: 35,
		EC: 37,
		CM: 38,
		NG: 40,
		KR: 43,
		CN: 55,
		SN: 67,
	},
	hosts: ["KR", "JP"],
	// 직전 우승국 + 최근 3개 대회 성적과 3년치 랭킹을 합친 점수 상위 5팀
	seeds: ["FR", "BR", "AR", "IT", "DE", "ES"],
	confPots: [["UEFA"], ["AFC", "CONMEBOL"], ["CAF", "CONCACAF"]],
	// 유럽이 11팀이라 조마다 한 팀씩 넣고 남은 3팀은 3포트 자리에 들어갔다.
	overflow: { from: 1, to: 2 },
	fixed: [
		{ code: "FR", group: 0, role: "holder" },
		{ code: "KR", group: 3, role: "host" },
		{ code: "JP", group: 7, role: "host" },
	],
};

/** 2006 독일 — 랭킹은 2005년 11월, 2·3·4포트는 대륙별 */
const EDITION_2006: DrawEdition = {
	presetId: "2006",
	rankingDate: "2005-11",
	ranks: {
		BR: 1,
		CZ: 2,
		NL: 3,
		AR: 4,
		FR: 5,
		ES: 6,
		MX: 7,
		US: 8,
		"GB-ENG": 9,
		PT: 10,
		IT: 12,
		SE: 14,
		JP: 15,
		DE: 16,
		IR: 19,
		HR: 20,
		CR: 21,
		PL: 23,
		TN: 28,
		KR: 29,
		PY: 30,
		SA: 32,
		CH: 36,
		EC: 37,
		UA: 40,
		CI: 41,
		RS: 47,
		AU: 49,
		GH: 50,
		TT: 51,
		TG: 56,
		AO: 62,
	},
	hosts: ["DE"],
	// 최근 2개 대회 성적과 3년치 랭킹을 합친 점수 상위 7팀
	seeds: ["BR", "GB-ENG", "ES", "MX", "FR", "IT", "AR"],
	confPots: [["CAF", "CONMEBOL", "OFC"], ["UEFA"], ["AFC", "CONCACAF"]],
	// 유럽이 9팀이라 랭킹이 가장 낮은 세르비아 몬테네그로만 따로 뺐다.
	// 실제로는 혼자 특별 포트였고, 7팀뿐이던 4포트 자리에 들어갔다.
	pot4Forced: ["RS"],
	fixed: [
		{ code: "DE", group: 0, role: "host" },
		{ code: "BR", group: 5, role: "holder" },
	],
	// 호주는 2006년 1월 AFC 로 옮기기 전, 오세아니아 소속으로 예선을 치렀다.
	confOverride: { AU: "OFC" },
};

/** 2010 남아공 — 1포트는 2009년 10월 랭킹, 2·3·4포트는 대륙별 */
const EDITION_2010: DrawEdition = {
	presetId: "2010",
	rankingDate: "2009-10",
	ranks: {
		BR: 1,
		ES: 2,
		NL: 3,
		IT: 4,
		DE: 5,
		AR: 6,
		"GB-ENG": 7,
		FR: 9,
		PT: 10,
		US: 11,
		CH: 13,
		CM: 14,
		GR: 16,
		CL: 17,
		MX: 18,
		CI: 19,
		RS: 20,
		PY: 21,
		AU: 24,
		UY: 25,
		DK: 27,
		DZ: 29,
		NG: 32,
		SK: 33,
		HN: 35,
		GH: 38,
		JP: 40,
		KR: 48,
		SI: 49,
		NZ: 83,
		ZA: 85,
		KP: 91,
	},
	hosts: ["ZA"],
	confPots: [["AFC", "CONCACAF", "OFC"], ["CAF", "CONMEBOL"], ["UEFA"]],
	fixed: [{ code: "ZA", group: 0, role: "host" }],
};

/** 2014 브라질 — 1포트는 2013년 10월 랭킹, 2·3·4포트는 대륙별 */
const EDITION_2014: DrawEdition = {
	presetId: "2014",
	rankingDate: "2013-10",
	ranks: {
		ES: 1,
		DE: 2,
		AR: 3,
		CO: 4,
		BE: 5,
		UY: 6,
		CH: 7,
		NL: 8,
		IT: 9,
		"GB-ENG": 10,
		BR: 11,
		CL: 12,
		US: 13,
		PT: 14,
		GR: 15,
		BA: 16,
		CI: 17,
		HR: 18,
		RU: 19,
		FR: 21,
		EC: 22,
		GH: 23,
		MX: 24,
		CR: 31,
		DZ: 32,
		NG: 33,
		HN: 34,
		JP: 44,
		IR: 49,
		KR: 56,
		AU: 57,
		CM: 59,
	},
	hosts: ["BR"],
	confPots: [["CAF", "CONMEBOL"], ["AFC", "CONCACAF"], ["UEFA"]],
	// 유럽이 9팀이라 한 팀을 추첨으로 2포트에 옮겼다 (실제로는 이탈리아).
	overflow: { from: 3, to: 1 },
	fixed: [{ code: "BR", group: 0, role: "host" }],
};

/** 2018 러시아 — 2017년 10월 랭킹 */
const EDITION_2018: DrawEdition = {
	presetId: "2018",
	rankingDate: "2017-10",
	ranks: {
		DE: 1,
		BR: 2,
		PT: 3,
		AR: 4,
		BE: 5,
		PL: 6,
		FR: 7,
		ES: 8,
		PE: 10,
		CH: 11,
		"GB-ENG": 12,
		CO: 13,
		MX: 16,
		UY: 17,
		HR: 18,
		DK: 19,
		IS: 21,
		CR: 22,
		SE: 25,
		TN: 28,
		EG: 30,
		SN: 32,
		IR: 34,
		RS: 38,
		NG: 41,
		AU: 43,
		JP: 44,
		MA: 48,
		PA: 49,
		KR: 62,
		SA: 63,
		RU: 65,
	},
	hosts: ["RU"],
	fixed: [{ code: "RU", group: 0, role: "host" }],
};

/** 2022 카타르 — 2022년 3월 31일 랭킹 */
const EDITION_2022: DrawEdition = {
	presetId: "2022",
	rankingDate: "2022-03",
	ranks: {
		BR: 1,
		BE: 2,
		FR: 3,
		AR: 4,
		"GB-ENG": 5,
		ES: 7,
		PT: 8,
		MX: 9,
		NL: 10,
		DK: 11,
		DE: 12,
		UY: 13,
		CH: 14,
		US: 15,
		HR: 16,
		"GB-WLS": 18,
		SN: 20,
		IR: 21,
		JP: 23,
		MA: 24,
		RS: 25,
		PL: 26,
		KR: 29,
		CR: 31,
		TN: 35,
		CM: 37,
		CA: 38,
		AU: 42,
		EC: 46,
		SA: 49,
		QA: 51,
		GH: 60,
	},
	hosts: ["QA"],
	// 추첨(2022-04-01) 때 플레이오프가 끝나지 않아 랭킹과 상관없이 4포트였다.
	pot4Forced: ["GB-WLS", "CR", "AU"],
	fixed: [{ code: "QA", group: 0, role: "host" }],
};

export const DRAW_EDITIONS: DrawEdition[] = [
	EDITION_2022,
	EDITION_2018,
	EDITION_2014,
	EDITION_2010,
	EDITION_2006,
	EDITION_2002,
];

export function getDrawEdition(presetId: string): DrawEdition | undefined {
	return DRAW_EDITIONS.find((e) => e.presetId === presetId);
}
