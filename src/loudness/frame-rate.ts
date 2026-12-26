/** 揃える先の値(research.md の R10)。 */
const standardRates = [
  10,
  12,
  12.5,
  15,
  20,
  24000 / 1001,
  24,
  25,
  30000 / 1001,
  30,
  48,
  50,
  60000 / 1001,
  60,
  120000 / 1001,
  120,
]
const tolerance = 0.0005

/** 動画本体から求めた平均のフレームレートを、標準の値に揃える。該当がなければ平均のまま返す。 */
export function snapFrameRate(average: number): number {
  const distance = (rate: number) => Math.abs(average - rate) / rate
  const nearest = standardRates.reduce((best, rate) => (distance(rate) < distance(best) ? rate : best))
  return distance(nearest) <= tolerance ? nearest : average
}
