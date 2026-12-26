## Summary
- 

## Changes
- 

## Validation
Build the frontend first: the backend compiles it in, so the cargo commands fail without it.

- [ ] `npm ci --prefix frontend && npm run build --prefix frontend`
- [ ] `cargo fmt --manifest-path backend/Cargo.toml --check`
- [ ] `cargo clippy --manifest-path backend/Cargo.toml --all-targets --locked -- -D warnings`
- [ ] `cargo test --manifest-path backend/Cargo.toml --locked`

## Notes
- [ ] No breaking changes
