/**
 * 2002~2022 월드컵 본선 명단과 감독 (영어 위키백과 "{year} FIFA World Cup squads").
 * scripts/fetchHistoricSquads.ts 로 다시 만든다.
 */
import y2002 from "./2002.json";
import y2006 from "./2006.json";
import y2010 from "./2010.json";
import y2014 from "./2014.json";
import y2018 from "./2018.json";
import y2022 from "./2022.json";

export interface HistoricPlayer {
	/** 등번호 */
	no: number;
	pos: "GK" | "DF" | "MF" | "FW";
	name: string;
	/** 대회 개막일 기준 나이 */
	age: number;
	/** 대회 직전까지 A매치 출전 수 */
	caps: number;
}

export interface HistoricTeam {
	coach: string;
	players: HistoricPlayer[];
}

type Edition = Record<string, HistoricTeam>;

const EDITIONS: Record<string, Edition> = {
	"2002": y2002 as Edition,
	"2006": y2006 as Edition,
	"2010": y2010 as Edition,
	"2014": y2014 as Edition,
	"2018": y2018 as Edition,
	"2022": y2022 as Edition,
};

/** 당시 명단이 있는 프리셋 id */
export const HISTORIC_SQUAD_EDITIONS = Object.keys(EDITIONS);

export function hasHistoricSquads(presetId: string | null | undefined) {
	return !!presetId && presetId in EDITIONS;
}

export function getHistoricTeam(
	presetId: string | null | undefined,
	code: string,
): HistoricTeam | undefined {
	if (!presetId) return undefined;
	return EDITIONS[presetId]?.[code];
}
