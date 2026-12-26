//! 計算が ITU-R BS.1770 と contracts/loudness-worker.md のとおりか確かめる。
//! 検証用の実装との比較と EBU Tech 3341 の信号は、WASM を通して TypeScript 側で確かめる。

use loudness::coefficients::{Section, TABLE, find};
use loudness::meter::{Meter, gated_loudness};

const JSON: &str =
    include_str!("../../../specs/001-local-media-player/contracts/k-weighting/coefficients.json");

/// `design.py` が出力する、1行に値が1つだけの JSON を読む。
fn read_json() -> Vec<(u32, Vec<f64>)> {
    let mut rates: Vec<(u32, Vec<f64>)> = Vec::new();
    for line in JSON.lines().map(|line| line.trim().trim_end_matches(',')) {
        if let Some(name) = line.strip_suffix(": {")
            && let Ok(rate) = name.trim_matches('"').parse()
        {
            rates.push((rate, Vec::new()));
        } else if let Ok(value) = line.parse::<f64>() {
            rates.last_mut().unwrap().1.push(value);
        }
    }
    rates
}

/// 再現できる雑音。1サンプルでもブロックの位置がずれれば値が変わる。
fn noise(length: usize) -> Vec<f32> {
    let mut state = 1_u32;
    let next = || {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        state as f32 / u32::MAX as f32 - 0.5
    };
    std::iter::repeat_with(next).take(length).collect()
}

fn filter(input: &[f64], [b0, b1, b2, a1, a2]: Section) -> Vec<f64> {
    let mut output = vec![0.0; input.len()];
    for n in 0..input.len() {
        let x = |delay| if n >= delay { input[n - delay] } else { 0.0 };
        let y = |delay| if n >= delay { output[n - delay] } else { 0.0 };
        output[n] = b0 * x(0) + b1 * x(1) + b2 * x(2) - a1 * y(1) - a2 * y(2);
    }
    output
}

fn measure(sample_rate: f64, weights: &[f64], channels: &[&[f32]]) -> Meter {
    let mut meter = Meter::new(sample_rate, weights).unwrap();
    let frames = channels[0].len();
    for (index, samples) in channels.iter().enumerate() {
        meter.channel(index, frames).copy_from_slice(samples);
    }
    meter.process(frames);
    meter
}

#[test]
fn 係数の表は契約の値とビット単位で一致する() {
    let bits = |values: &[f64]| values.iter().map(|v| v.to_bits()).collect::<Vec<_>>();
    let expected = read_json();
    assert_eq!(expected.len(), 17);
    assert_eq!(TABLE.len(), 17);
    for ((rate, sections), (expected_rate, values)) in TABLE.iter().zip(&expected) {
        assert_eq!(rate, expected_rate);
        assert_eq!(bits(sections.as_flattened()), bits(values), "{rate} Hz");
        assert_eq!(find(f64::from(*rate)), Some((*rate, *sections)));
    }
}

#[test]
fn 表にない周波数には値を返さない() {
    for rate in [0.0, 37800.0, 44100.5, 50000.0, 768000.0, f64::NAN] {
        assert_eq!(find(rate), None);
        assert!(Meter::new(rate, &[1.0]).is_none());
    }
}

#[test]
fn ブロックの開始位置は最も近いサンプルに丸める() {
    let samples = noise(8000);
    let (_, [first, second]) = find(11025.0).unwrap();
    let input: Vec<f64> = samples.iter().copied().map(f64::from).collect();
    let filtered = filter(&filter(&input, first), second);

    // 11.025 kHz の 100 ms は 1102.5 サンプルで、奇数番目だけ 0.5 サンプル後ろになる
    let blocks = measure(11025.0, &[1.0], &[&samples]).blocks();
    assert_eq!(blocks.len(), 4);
    for (block, start) in blocks.iter().zip([0, 1103, 2205, 3308]) {
        let squares = filtered[start..start + 4410].iter().map(|y| y * y);
        let expected = squares.sum::<f64>() / 4410.0;
        assert!(
            (block / expected - 1.0).abs() < 1e-12,
            "{start}: {block} {expected}"
        );
    }
}

#[test]
fn 末尾の足りないブロックは捨てる() {
    let samples = noise(24000);
    let count = |rate, frames| measure(rate, &[1.0], &[&samples[..frames]]).blocks().len();
    assert_eq!(count(48000.0, 19199), 0);
    assert_eq!(count(48000.0, 19200), 1);
    assert_eq!(count(48000.0, 23999), 1);
    assert_eq!(count(48000.0, 24000), 2);
    assert_eq!(count(11025.0, 5512), 1);
    assert_eq!(count(11025.0, 5513), 2);
    assert_eq!(
        measure(48000.0, &[1.0], &[&samples[..19199]]).integrated(),
        None
    );
}

#[test]
fn チャンネルの値は重みを掛けて合計する() {
    let left = noise(48000);
    let right: Vec<f32> = left.iter().rev().copied().collect();
    let silence = vec![0.0; 48000];
    let blocks =
        |weights: &[f64], channels: &[&[f32]]| measure(48000.0, weights, channels).blocks();

    let (l, r) = (blocks(&[1.0], &[&left]), blocks(&[1.0], &[&right]));
    let both = blocks(&[1.0, 1.0], &[&left, &right]);
    let surround = blocks(
        &[1.0, 1.0, 1.0, 0.0, 1.41, 1.41],
        &[&silence, &silence, &left, &left, &silence, &right],
    );
    for k in 0..l.len() {
        assert!((both[k] / (l[k] + r[k]) - 1.0).abs() < 1e-12);
        assert!((surround[k] / (l[k] + 1.41 * r[k]) - 1.0).abs() < 1e-12);
    }
}

#[test]
fn 絶対ゲートはマイナス70_lufs以下を除く() {
    let boundary = 10_f64.powf((-70.0 + 0.691) / 10.0);
    assert_eq!(gated_loudness(&[boundary * (1.0 - 1e-9)]), None);
    let above = gated_loudness(&[boundary * (1.0 + 1e-9)]).unwrap();
    assert!((above + 70.0).abs() < 1e-6);

    // 除いたブロックは、相対ゲートの基準になる平均にも入らない
    let kept = gated_loudness(&[1.0, 1e-8, 1e-8, 1e-8]).unwrap();
    assert!((kept + 0.691).abs() < 1e-12);
}

#[test]
fn 相対ゲートは平均より10_lu低い値以下を除く() {
    let loudness = |power: f64| -0.691 + 10.0 * power.log10();
    let assert_close = |blocks: &[f64], power: f64| {
        let actual = gated_loudness(blocks).unwrap();
        assert!(
            (actual - loudness(power)).abs() < 1e-12,
            "{blocks:?}: {actual}"
        );
    };
    // 19 と 1 の平均は 10 なので、1 はちょうど 10 LU 低い
    assert_close(&[19.0, 1.0], 19.0);
    assert_close(&[19.0, 1.0 - 1e-6], 19.0);
    assert_close(&[19.0, 1.0 + 1e-6], (20.0 + 1e-6) / 2.0);
}

#[test]
fn 無音では値がない() {
    let silence = vec![0.0; 96000];
    let meter = measure(48000.0, &[1.0, 1.0], &[&silence, &silence]);
    assert_eq!(meter.blocks().len(), 17);
    assert_eq!(meter.integrated(), None);
    assert_eq!(gated_loudness(&[]), None);
}
