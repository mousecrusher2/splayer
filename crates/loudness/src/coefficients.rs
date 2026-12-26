//! K 特性フィルターの係数。

/// 2次のフィルター1段。並びは `b0, b1, b2, a1, a2` で、`a0` は 1 とする。
pub type Section = [f64; 5];

pub static TABLE: [(u32, [Section; 2]); 0] = [];

/// 表にある周波数と、その係数を返す。
pub fn find(_sample_rate: f64) -> Option<(u32, [Section; 2])> {
    unimplemented!()
}
