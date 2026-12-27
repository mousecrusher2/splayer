//! フィルター、ブロックの集計、ゲート。

use crate::coefficients::{self, Section};

/// 1ブロック(400 ms)に含まれる、ずらす幅(100 ms)の数。
const HOPS_PER_BLOCK: usize = 4;

/// 2チャンネル分の値。SIMD の1レジスターに収まり、チャンネルごとの計算の順序は変わらない。
type Lanes = [f64; 2];

fn lanes(value: impl Fn(usize) -> f64) -> Lanes {
    [value(0), value(1)]
}

/// 2段のフィルターの状態と、進行中の 100 ms の二乗和。
#[derive(Clone, Default)]
struct ChannelPair {
    states: [[Lanes; 2]; 2],
    sum: Lanes,
}

impl ChannelPair {
    fn process(&mut self, sections: &[Section; 2], left: &[f32], right: &[f32]) {
        let Self {
            mut states,
            mut sum,
        } = *self;
        for (&left, &right) in left.iter().zip(right) {
            let mut value = [f64::from(left), f64::from(right)];
            for ([b0, b1, b2, a1, a2], [s1, s2]) in sections.iter().zip(&mut states) {
                let x = value;
                let y = lanes(|i| b0 * x[i] + s1[i]);
                *s1 = lanes(|i| b1 * x[i] - a1 * y[i] + s2[i]);
                *s2 = lanes(|i| b2 * x[i] - a2 * y[i]);
                value = y;
            }
            sum = lanes(|i| sum[i] + value[i] * value[i]);
        }
        *self = Self { states, sum };
    }
}

/// 全チャンネルのサンプルを順に受け取り、統合ラウドネスを求める。
pub struct Meter {
    sample_rate: u32,
    sections: [Section; 2],
    weights: Vec<f64>,
    input: Vec<Vec<f32>>,
    pairs: Vec<ChannelPair>,
    /// 計算を終えた 100 ms ごとの、チャンネルの重みを付けた二乗和。
    hops: Vec<f64>,
    /// 進行中の 100 ms の残りのサンプル数。
    remaining: usize,
}

impl Meter {
    /// `weights` の長さがチャンネル数。係数の表にない周波数では `None` を返す。
    #[must_use]
    pub fn new(sample_rate: f64, weights: &[f64]) -> Option<Self> {
        let (sample_rate, sections) = coefficients::find(sample_rate)?;
        let mut meter = Self {
            sample_rate,
            sections,
            weights: weights.to_vec(),
            input: vec![Vec::new(); weights.len()],
            pairs: vec![ChannelPair::default(); weights.len().div_ceil(2)],
            hops: Vec::new(),
            remaining: 0,
        };
        meter.remaining = meter.hop_frames(0);
        Some(meter)
    }

    /// `k` 番目のブロックが始まるサンプル。`floor(k × fs / 10 + 0.5)` を整数で求める。
    fn block_start(&self, k: usize) -> u64 {
        (k as u64 * u64::from(self.sample_rate) + 5) / 10
    }

    #[expect(
        clippy::cast_possible_truncation,
        reason = "差は 100 ms 分のサンプル数なので、32ビットに収まる"
    )]
    fn hop_frames(&self, k: usize) -> usize {
        (self.block_start(k + 1) - self.block_start(k)) as usize
    }

    /// 次に計算するサンプルを書き込む場所。
    ///
    /// 足りなければ全チャンネルの領域を同時に広げるため、同じ `frames` で続けて呼ぶ間は、
    /// 先に返した場所が動かない。
    pub fn channel(&mut self, index: usize, frames: usize) -> &mut [f32] {
        if self.input[index].len() < frames {
            for samples in &mut self.input {
                samples.resize(frames, 0.0);
            }
        }
        &mut self.input[index][..frames]
    }

    /// `channel` に書き込んだサンプルを計算に加える。
    pub fn process(&mut self, frames: usize) {
        let mut start = 0;
        while start < frames {
            let end = frames.min(start + self.remaining);
            for (pair, input) in self.pairs.iter_mut().zip(self.input.chunks(2)) {
                let left = &input[0][start..end];
                let right = input.get(1).map_or(left, |samples| &samples[start..end]);
                pair.process(&self.sections, left, right);
            }
            self.remaining -= end - start;
            if self.remaining == 0 {
                self.finish_hop();
            }
            start = end;
        }
    }

    fn finish_hop(&mut self) {
        let sums = self.pairs.iter().flat_map(|pair| pair.sum);
        let weighted = self
            .weights
            .iter()
            .zip(sums)
            .map(|(weight, sum)| weight * sum);
        self.hops.push(weighted.sum());
        for pair in &mut self.pairs {
            pair.sum = Lanes::default();
        }
        self.remaining = self.hop_frames(self.hops.len());
    }

    /// 400 ms ブロックごとの、チャンネルの重みを付けた平均二乗。
    ///
    /// ブロックの長さは表のどの周波数でも整数なので、ブロックは連続する4つの 100 ms とちょうど重なる。
    /// 部分和を足すだけで引かないため、長い音声でも誤差は積もらない。
    #[must_use]
    pub fn blocks(&self) -> Vec<f64> {
        let frames = f64::from(self.sample_rate * 4 / 10);
        let hops = self.hops.windows(HOPS_PER_BLOCK);
        hops.map(|hops| hops.iter().sum::<f64>() / frames).collect()
    }

    /// 統合ラウドネス(LUFS)。定まらなければ `None` を返す。
    #[must_use]
    pub fn integrated(&self) -> Option<f64> {
        gated_loudness(&self.blocks())
    }
}

/// ブロックの値に2つのゲートを適用し、統合ラウドネス(LUFS)を求める。
///
/// 境界の値を正しく除くため、対数にせず、平均二乗のまま比べる。
#[must_use]
pub fn gated_loudness(blocks: &[f64]) -> Option<f64> {
    let absolute = 10_f64.powf((-70.0 + 0.691) / 10.0);
    let relative = mean_above(blocks, absolute)? / 10.0;
    let power = mean_above(blocks, absolute.max(relative))?;
    Some(-0.691 + 10.0 * power.log10())
}

fn mean_above(blocks: &[f64], threshold: f64) -> Option<f64> {
    let (sum, count) = blocks
        .iter()
        .filter(|&&power| power > threshold)
        .fold((0.0, 0), |(sum, count), power| (sum + power, count + 1));
    (count > 0).then(|| sum / f64::from(count))
}
