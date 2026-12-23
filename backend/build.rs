// The frontend is compiled into the binary (see `Frontend` in src/main.rs). Cargo tracks the embedded files it
// already knows about, but not a new file appearing in the folder, so watch the whole folder: a rebuilt frontend
// always produces a binary that contains it, even when a build cache is in use.
fn main() {
    println!("cargo:rerun-if-changed=../frontend/dist");
}
