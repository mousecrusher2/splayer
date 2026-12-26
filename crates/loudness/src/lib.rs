//! ITU-R BS.1770 の統合ラウドネスの計算。

use wasm_bindgen::prelude::wasm_bindgen;

/// 計算の入口。中身は US2 で実装する。
#[wasm_bindgen]
pub fn ready() -> bool {
    true
}
