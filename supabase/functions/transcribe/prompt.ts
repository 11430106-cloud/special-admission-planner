export const VOCABULARY =
  '臺灣高中生講特殊選才的申請近況。校名簡稱：臺大、清大、陽明交大、成大、政大、中央、中山、中興、中正、師大、北大、北市大、北教大、北藝大、臺藝大、中教大、高師大、海大、嘉大、宜大、暨大、東華、聯大、南大、屏大、東大、高大、金大、元智、中原、輔大、東吳、淡江、逢甲、東海、靜宜、銘傳、世新、文化、實踐、長庚、北醫、高醫、中山醫、馬偕、慈濟、義守、亞大、大同、真理、長榮、南華、佛光。詞彙：資工、電機、物理、備審、自傳、讀書計畫、推薦函、複試、報名、繳費、上傳。';

const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').replace(/台/g, '臺');
const PROMPT = letters(VOCABULARY);

/** 沒人講話時模型會照抄提示詞，整段或其中一截 */
export function spoken(text: string): string {
  const said = letters(text);
  const echo =
    said.startsWith(PROMPT.slice(0, 12)) || (said.length >= 16 && PROMPT.includes(said));
  return echo ? '' : text;
}
