//! ITU-R BS.1770 の統合ラウドネスの計算。このファイルは WASM の入口で、計算は `meter` にある。

pub mod coefficients;
pub mod meter;

use meter::Meter;
use wasm_bindgen::prelude::wasm_bindgen;

// 周波数は、小数が整数に切り捨てられて別の周波数として通らないように f64 で受け取る

/// 係数の表にある周波数か。
#[wasm_bindgen(js_name = supportsSampleRate)]
#[must_use]
pub fn supports_sample_rate(sample_rate: f64) -> bool {
    coefficients::find(sample_rate).is_some()
}

/// 統合ラウドネスの計算。
#[wasm_bindgen]
pub struct LoudnessMeter(Meter);

#[wasm_bindgen]
impl LoudnessMeter {
    /// 係数の表にない周波数では `None` を返す。
    pub fn create(sample_rate: f64, weights: &[f64]) -> Option<Self> {
        Meter::new(sample_rate, weights).map(Self)
    }

    /// 書き込む場所の、WASM のメモリでの位置を返す。
    pub fn channel(&mut self, index: usize, frames: usize) -> *mut f32 {
        self.0.channel(index, frames).as_mut_ptr()
    }

    /// `channel` に書き込んだサンプルを計算に加える。
    pub fn process(&mut self, frames: usize) {
        self.0.process(frames);
    }

    /// 統合ラウドネス(LUFS)。定まらなければ `None` を返す。
    #[must_use]
    pub fn integrated(&self) -> Option<f64> {
        self.0.integrated()
    }
}
