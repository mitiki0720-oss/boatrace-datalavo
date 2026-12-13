export type BoatPredictionRangePresetPayload = {
	key: string;
	label: string;
	materialText: string;
};

const EXPECTED_RACES: Record<string, readonly number[]> = {
	"1r6r": [1, 2, 3, 4, 5, 6],
	"7r12r": [7, 8, 9, 10, 11, 12],
};

export function readBoatPredictionMaterialRaceNumbers(materialText: string): number[] {
	return [...materialText.matchAll(/^レース番号:\s*(\d+)R\s*$/gmu)].map((match) => Number(match[1]));
}

export function assertBoatPredictionRangePayload(preset: BoatPredictionRangePresetPayload): readonly number[] {
	const expected = EXPECTED_RACES[preset.key];
	if (!expected) throw new Error(`未対応のコピー範囲です: ${preset.key}`);
	const actual = readBoatPredictionMaterialRaceNumbers(preset.materialText);
	if (JSON.stringify(actual) !== JSON.stringify(expected)) {
		throw new Error(`${preset.label}素材のレース構成が不正です: ${actual.join(",") || "なし"}`);
	}
	if (!preset.materialText.includes("【GPT素材ヘッダー】") || !preset.materialText.includes("【競艇予想依頼｜COPY RANGE｜ルール v3.0】")) {
		throw new Error(`${preset.label}素材の共有ヘッダーが不足しています`);
	}
	if (/【EX会場共有情報|【EX参照情報】|【KURARI BOAT EX|【EXレース分析】|【EX選手情報】|【Monthly 過去参考】|\[B2\. MY ANALYSIS LOG/u.test(preset.materialText)) {
		throw new Error(`${preset.label}素材に旧分析データが含まれています`);
	}
	for (const raceNo of expected) {
		const marker = `====================\n${raceNo}R\n====================`;
		const start = preset.materialText.indexOf(marker);
		const nextRaceNo = raceNo + 1;
		const end = expected.includes(nextRaceNo)
			? preset.materialText.indexOf(`====================\n${nextRaceNo}R\n====================`, start + marker.length)
			: preset.materialText.length;
		const block = start >= 0 && end >= 0 ? preset.materialText.slice(start, end) : "";
		if (!block.includes("【通常のレース素材】") || !block.includes("[A. レース基本情報]") || !block.includes(`レース番号: ${raceNo}R`)) {
			throw new Error(`${raceNo}R素材の基本情報が不足しています`);
		}
		if (block.includes("【EX参照情報】") || block.includes("【KURARI BOAT EX") || block.includes("[B2. MY ANALYSIS LOG")) {
			throw new Error(`${raceNo}R素材に旧分析データが含まれています`);
		}
		if (!block.includes("ステータス: Rデータ取得待ち") && !block.includes("[D. 出走表 基本データ]")) {
			throw new Error(`${raceNo}R素材の出走表が不足しています`);
		}
	}
	return expected;
}

export async function copyBoatPredictionRangePreset(
	preset: BoatPredictionRangePresetPayload,
	writeText: (text: string) => Promise<void>,
): Promise<readonly number[]> {
	const raceNumbers = assertBoatPredictionRangePayload(preset);
	await writeText(preset.materialText);
	return raceNumbers;
}
