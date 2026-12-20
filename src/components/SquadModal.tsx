import { X } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Country } from "../data/countries";
import { useI18n } from "../i18nContext";
import type { Position } from "../types";
import { POSITION_LABELS } from "../types";
import {
	autoSelectXI,
	getCoach,
	getSquad,
	hasRealPlayers,
} from "../utils/playerLoader";

interface SquadModalProps {
	team: Country;
	formationId: string;
	selectedXI: Set<number>;
	onChangeXI: (teamCode: string, xi: Set<number>) => void;
	onClose: () => void;
	readOnly?: boolean;
	/** 2002~2022 프리셋 id — 주면 그 대회 실제 명단과 감독을 보여 준다 */
	squadEdition?: string | null;
}

const POSITION_ORDER: Position[] = ["GK", "DEF", "MID", "FWD"];

type SortKey =
	| "number"
	| "name"
	| "position"
	| "overall"
	| "pace"
	| "shooting"
	| "passing"
	| "dribbling"
	| "defending"
	| "physical"
	| "height"
	| "age";
type SortDir = "asc" | "desc";
const POSITION_FILTERS: Array<{
	labelKey: string;
	value: Position | "ALL";
}> = [
	{ labelKey: "squad.filter.all", value: "ALL" },
	{ labelKey: "GK", value: "GK" },
	{ labelKey: "DF", value: "DEF" },
	{ labelKey: "MF", value: "MID" },
	{ labelKey: "FW", value: "FWD" },
];

function StatCell({ value }: { value: number }) {
	const pct = Math.min(100, ((value - 30) / 69) * 100);
	return (
		<td className="stat-cell">
			<span className="stat-value num">{value}</span>
			<span className="stat-bar" style={{ width: `${pct}%` }} />
		</td>
	);
}

export function SquadModal({
	team,
	formationId,
	selectedXI,
	onChangeXI,
	onClose,
	readOnly = false,
	squadEdition = null,
}: SquadModalProps) {
	const { t, tName } = useI18n();
	const modalRef = useRef<HTMLDivElement>(null);
	const [filter, setFilter] = useState<Position | "ALL">("ALL");
	const [localXI, setLocalXI] = useState<Set<number>>(() => {
		if (selectedXI.size > 0) return new Set(selectedXI);
		return new Set<number>();
	});
	const [zoomPhoto, setZoomPhoto] = useState<{
		src: string;
		name: string;
	} | null>(null);
	const [sortKey, setSortKey] = useState<SortKey | null>("overall");
	const [sortDir, setSortDir] = useState<SortDir>("asc");

	const squad = useMemo(
		() => getSquad(team, squadEdition),
		[team, squadEdition],
	);
	const isReal = hasRealPlayers(team.code, squadEdition);
	const coach = getCoach(team.code, squadEdition);

	// 선택된 XI가 없으면 자동 선택 후 저장
	useEffect(() => {
		if (selectedXI.size === 0 && squad.length > 0) {
			const auto = autoSelectXI(squad, formationId);
			setLocalXI(auto);
			onChangeXI(team.code, auto);
		}
	}, [selectedXI.size, squad, formationId, team.code, onChangeXI]);

	// 모달 열릴 때 포커스 이동
	useEffect(() => {
		const firstBtn = modalRef.current?.querySelector<HTMLElement>("button");
		firstBtn?.focus();
	}, []);

	// 외부 클릭으로 닫기 (사진 확대 중이면 사진만 닫기)
	useEffect(() => {
		const handleClick = (e: MouseEvent) => {
			if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
				if (zoomPhoto) {
					setZoomPhoto(null);
				} else {
					onClose();
				}
			}
		};
		document.addEventListener("mousedown", handleClick);
		return () => document.removeEventListener("mousedown", handleClick);
	}, [onClose, zoomPhoto]);

	// ESC로 닫기 (사진 확대 중이면 사진만 닫기)
	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				if (zoomPhoto) {
					setZoomPhoto(null);
				} else {
					onClose();
				}
			}
		};
		document.addEventListener("keydown", handleKey);
		return () => document.removeEventListener("keydown", handleKey);
	}, [onClose, zoomPhoto]);

	const togglePlayer = (playerId: number) => {
		if (readOnly) return;
		const next = new Set(localXI);
		if (next.has(playerId)) {
			next.delete(playerId);
		} else if (next.size < 11) {
			next.add(playerId);
		}
		setLocalXI(next);
	};

	const handleAutoSelect = () => {
		const auto = autoSelectXI(squad, formationId);
		setLocalXI(auto);
	};

	const handleReset = () => {
		setLocalXI(new Set());
	};

	const handleConfirm = () => {
		onChangeXI(team.code, localXI);
		onClose();
	};

	const toggleSort = (key: SortKey) => {
		if (sortKey === key) {
			setSortDir((d) => (d === "desc" ? "asc" : "desc"));
		} else {
			setSortKey(key);
			setSortDir("asc");
		}
	};

	// 포지션별 필터링
	const filtered =
		filter === "ALL" ? squad : squad.filter((p) => p.position === filter);

	// 정렬: 사용자 선택 컬럼 우선, 기본은 포지션 → OVR 내림차순
	const sorted = [...filtered].sort((a, b) => {
		if (sortKey) {
			const dir = sortDir === "desc" ? -1 : 1;
			if (sortKey === "name") {
				return dir * -a.name.localeCompare(b.name);
			}
			if (sortKey === "position") {
				const diff =
					POSITION_ORDER.indexOf(a.position) -
					POSITION_ORDER.indexOf(b.position);
				return diff !== 0 ? dir * -diff : b.overall - a.overall;
			}
			return dir * -(a[sortKey] - b[sortKey]);
		}
		const posA = POSITION_ORDER.indexOf(a.position);
		const posB = POSITION_ORDER.indexOf(b.position);
		if (posA !== posB) return posA - posB;
		return b.overall - a.overall;
	});

	// 선발 XI 내 포지션 카운트
	const xiCounts: Record<Position, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
	for (const p of squad) {
		if (localXI.has(p.id)) {
			xiCounts[p.position]++;
		}
	}

	// 팀 평균 OVR
	const avgOverall =
		squad.length > 0
			? Math.round(squad.reduce((s, p) => s + p.overall, 0) / squad.length)
			: 0;

	const xiPlayers = squad.filter((p) => localXI.has(p.id));
	const xiAvg =
		xiPlayers.length > 0
			? Math.round(
					xiPlayers.reduce((s, p) => s + p.overall, 0) / xiPlayers.length,
				)
			: 0;

	return (
		<div
			className="squad-overlay"
			role="dialog"
			aria-modal="true"
			aria-labelledby="squad-title"
		>
			<div className="squad-modal panel" ref={modalRef}>
				<div className="squad-header">
					<h3 id="squad-title">
						{t("squad.title", { flag: team.flag, name: tName(team) })}
					</h3>
					<span className="squad-avg num">
						{t("squad.avg", { value: avgOverall })}
					</span>
					<button
						type="button"
						className="icon-btn squad-close"
						onClick={onClose}
						aria-label={t("squad.close")}
					>
						<X size={18} weight="bold" />
					</button>
				</div>

				{coach && (
					<div className="squad-era">
						<span className="badge">
							{t("squad.edition", { year: squadEdition ?? "" })}
						</span>
						<span className="squad-coach">
							<span className="squad-coach-label">{t("squad.coach")}</span>
							<span className="squad-coach-name">{coach}</span>
						</span>
					</div>
				)}

				<div className="squad-xi-info">
					<span className="xi-count num">
						{t("squad.starting", { count: localXI.size })}
						{xiAvg > 0 && (
							<span className="xi-avg">
								{t("squad.startingAvg", { value: xiAvg })}
							</span>
						)}
					</span>
					<span className="xi-positions num">
						GK:{xiCounts.GK} / DF:{xiCounts.DEF} / MF:{xiCounts.MID} / FW:
						{xiCounts.FWD}
					</span>
					{!isReal && (
						<span className="xi-legend">
							<span className="name-generated">*</span>
							{t("squad.generated")}
						</span>
					)}
				</div>

				<fieldset className="squad-filters" aria-label={t("squad.filter")}>
					{POSITION_FILTERS.map((f) => (
						<button
							key={f.value}
							type="button"
							className={`chip ${filter === f.value ? "is-selected" : ""}`}
							onClick={() => setFilter(f.value)}
							aria-pressed={filter === f.value}
						>
							{f.value === "ALL" ? t(f.labelKey) : f.labelKey}
						</button>
					))}
				</fieldset>

				<div className="squad-table-wrap">
					<table className="squad-table">
						<thead>
							<tr>
								{!readOnly && (
									<th className="th-check">{t("squad.column.starter")}</th>
								)}
								<th
									className="th-num th-sortable"
									onClick={() => toggleSort("number")}
								>
									#
									{sortKey === "number"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-name th-sortable"
									onClick={() => toggleSort("name")}
								>
									{t("squad.column.name")}
									{sortKey === "name" ? (sortDir === "desc" ? " ▼" : " ▲") : ""}
								</th>
								<th
									className="th-pos th-sortable"
									onClick={() => toggleSort("position")}
								>
									{t("squad.column.position")}
									{sortKey === "position"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-ovr th-sortable"
									onClick={() => toggleSort("overall")}
								>
									OVR
									{sortKey === "overall"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-stat th-sortable"
									onClick={() => toggleSort("pace")}
								>
									{t("squad.column.pace")}
									{sortKey === "pace" ? (sortDir === "desc" ? " ▼" : " ▲") : ""}
								</th>
								<th
									className="th-stat th-sortable"
									onClick={() => toggleSort("shooting")}
								>
									{t("squad.column.shooting")}
									{sortKey === "shooting"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-stat th-sortable"
									onClick={() => toggleSort("passing")}
								>
									{t("squad.column.passing")}
									{sortKey === "passing"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-stat th-sortable"
									onClick={() => toggleSort("dribbling")}
								>
									{t("squad.column.dribbling")}
									{sortKey === "dribbling"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-stat th-sortable"
									onClick={() => toggleSort("defending")}
								>
									{t("squad.column.defending")}
									{sortKey === "defending"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-stat th-sortable"
									onClick={() => toggleSort("physical")}
								>
									{t("squad.column.physical")}
									{sortKey === "physical"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-height th-sortable"
									onClick={() => toggleSort("height")}
								>
									{t("squad.column.height")}
									{sortKey === "height"
										? sortDir === "desc"
											? " ▼"
											: " ▲"
										: ""}
								</th>
								<th
									className="th-age th-sortable"
									onClick={() => toggleSort("age")}
								>
									{t("squad.column.age")}
									{sortKey === "age" ? (sortDir === "desc" ? " ▼" : " ▲") : ""}
								</th>
							</tr>
						</thead>
						<tbody>
							{sorted.map((p) => {
								const isSelected = localXI.has(p.id);
								return (
									<tr
										key={p.id}
										className={`squad-row ${isSelected ? "selected-row" : ""}`}
										onClick={readOnly ? undefined : () => togglePlayer(p.id)}
									>
										{!readOnly && (
											<td className="check-cell">
												<input
													type="checkbox"
													checked={isSelected}
													disabled={!isSelected && localXI.size >= 11}
													onChange={() => togglePlayer(p.id)}
													onClick={(e) => e.stopPropagation()}
												/>
											</td>
										)}
										<td className="num-cell num">{p.number}</td>
										<td className="name-cell">
											{p.photo && (
												<img
													className="player-photo"
													src={p.photo}
													alt={p.name}
													loading="lazy"
													onClick={(e) => {
														e.stopPropagation();
														setZoomPhoto({ src: p.photo!, name: p.name });
													}}
													onKeyDown={(e) => {
														if (e.key === "Enter") {
															e.stopPropagation();
															setZoomPhoto({ src: p.photo!, name: p.name });
														}
													}}
												/>
											)}
											{p.photo ? (
												<button
													type="button"
													className="name-clickable"
													onClick={(e) => {
														e.stopPropagation();
														setZoomPhoto({ src: p.photo!, name: p.name });
													}}
												>
													{p.name}
												</button>
											) : (
												<span>{p.name}</span>
											)}
											{!isReal && <span className="name-generated">*</span>}
										</td>
										<td className="pos-cell">
											<span className="badge">
												{POSITION_LABELS[p.position]}
											</span>
										</td>
										<td className="ovr-cell num">{p.overall}</td>
										<StatCell value={p.pace} />
										<StatCell value={p.shooting} />
										<StatCell value={p.passing} />
										<StatCell value={p.dribbling} />
										<StatCell value={p.defending} />
										<StatCell value={p.physical} />
										<td className="height-cell num">{p.height}</td>
										<td className="age-cell num">{p.age}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>

				<div className="squad-actions">
					{!readOnly && (
						<>
							<button type="button" className="btn" onClick={handleAutoSelect}>
								{t("squad.autoSelect")}
							</button>
							<button
								type="button"
								className="btn btn-ghost"
								onClick={handleReset}
							>
								{t("squad.reset")}
							</button>
							<button
								type="button"
								className="btn btn-primary"
								onClick={handleConfirm}
							>
								{t("squad.confirm")}
							</button>
						</>
					)}
					{readOnly && (
						<button type="button" className="btn btn-primary" onClick={onClose}>
							{t("squad.closeBtn")}
						</button>
					)}
				</div>
			</div>
			{zoomPhoto && (
				<button
					type="button"
					className="photo-zoom-overlay"
					onClick={(e) => {
						e.stopPropagation();
						setZoomPhoto(null);
					}}
					onMouseDown={(e) => e.stopPropagation()}
				>
					<div className="photo-zoom-card panel">
						<img src={zoomPhoto.src} alt={zoomPhoto.name} />
						<span className="photo-zoom-name">{zoomPhoto.name}</span>
					</div>
				</button>
			)}
		</div>
	);
}
