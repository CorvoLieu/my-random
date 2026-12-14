/**
 * The cosmetic fortune shown in the Xin xăm result scroll: a tier (always positive — this is a
 * light-hearted draw, nobody gets a bad fortune) and a Tết blessing. Picking is pure and takes an
 * `Rng` so it can be driven by `secureRandom` at runtime and by `seededRng` in tests.
 */
import { pickIndex, type Rng } from "../random";

export interface Blessing {
  phrase: string;
  gloss: string;
}

export const TIERS = ["Thượng thượng", "Thượng", "Trung bình"] as const;
export type Tier = (typeof TIERS)[number];

export const BLESSINGS: Blessing[] = [
  { phrase: "An khang thịnh vượng", gloss: "Peace and prosperity" },
  { phrase: "Vạn sự như ý", gloss: "May everything go your way" },
  { phrase: "Tấn tài tấn lộc", gloss: "Wealth and luck pour in" },
  { phrase: "Phúc lộc song toàn", gloss: "Fortune and blessings, both in full" },
  { phrase: "Cung chúc tân xuân", gloss: "Happy New Year wishes" },
  { phrase: "Tiền vào như nước", gloss: "Money flows in like water" },
  { phrase: "Sức khỏe dồi dào", gloss: "Abundant good health" },
  { phrase: "Gia đạo bình an", gloss: "Peace within the family" },
  { phrase: "Mã đáo thành công", gloss: "Swift success, like a galloping horse" },
  { phrase: "Xuất hành đại cát", gloss: "A lucky start to the year's first journey" },
  { phrase: "Như ý cát tường", gloss: "Good fortune, just as wished" },
  { phrase: "Thuận buồm xuôi gió", gloss: "Smooth sailing ahead" },
  { phrase: "Phát tài phát lộc", gloss: "Riches and luck on the rise" },
  { phrase: "Vui vẻ cả năm", gloss: "A joyful year all the way through" },
  { phrase: "Tân niên hạnh phúc", gloss: "Happiness in the new year" },
];

export interface Fortune {
  tier: Tier;
  blessing: Blessing;
}

export function pickFortune(rng: Rng): Fortune {
  return {
    tier: TIERS[pickIndex(TIERS.length, rng)],
    blessing: BLESSINGS[pickIndex(BLESSINGS.length, rng)],
  };
}
