//! フィルター、ブロックの集計、ゲート。

pub struct Meter {}

impl Meter {
    /// `weights` の長さがチャンネル数。係数の表にない周波数では `None` を返す。
    pub fn new(_sample_rate: f64, _weights: &[f64]) -> Option<Self> {
        unimplemented!()
    }

    /// 次に計算するサンプルを書き込む場所。
    pub fn channel(&mut self, _index: usize, _frames: usize) -> &mut [f32] {
        unimplemented!()
    }

    /// `channel` に書き込んだサンプルを計算に加える。
    pub fn process(&mut self, _frames: usize) {
        unimplemented!()
    }

    /// 400 ms ブロックごとの、チャンネルの重みを付けた平均二乗。
    pub fn blocks(&self) -> Vec<f64> {
        unimplemented!()
    }

    pub fn integrated(&self) -> Option<f64> {
        unimplemented!()
    }
}

/// ブロックの値に2つのゲートを適用し、統合ラウドネス(LUFS)を求める。
pub fn gated_loudness(_blocks: &[f64]) -> Option<f64> {
    unimplemented!()
}
