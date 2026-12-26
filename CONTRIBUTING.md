# Contributing

This project uses a lightweight, solo-friendly workflow to keep `main` stable.

## Branch naming

Use short-lived branches from `main`:

- `feat/<short-description>` for features
- `fix/<short-description>` for bug fixes
- `chore/<short-description>` for maintenance/docs/tooling
- `refactor/<short-description>` for code restructuring without behavior changes

Examples:

- `feat/energy-score-trend`
- `fix/cors-origin-parse`
- `chore/update-readme`

## Pull request workflow

1. Start from a clean, up-to-date `main`:
   ```bash
   git checkout main && git pull && git checkout -b <branch-name>
   ```
2. Make focused changes for one goal.
3. Run all validation checks (see below) and confirm they pass before opening a PR.
4. Open a PR into `main`. Use this exact body format (fill in the bracketed sections):
   ```bash
   gh pr create --title "<commit message>" --base main --body "## Summary
   - [one-line description of what this PR does]

   ## Changes
   - [list each file or behavior changed]

   ## Validation
   - [x] \`npm ci --prefix frontend && npm run build --prefix frontend\`
   - [x] \`cargo fmt --manifest-path backend/Cargo.toml --check\`
   - [x] \`cargo clippy --manifest-path backend/Cargo.toml --all-targets --locked -- -D warnings\`
   - [x] \`cargo test --manifest-path backend/Cargo.toml --locked\`

   ## Notes
   - [x] No breaking changes"
   ```
5. Merge via PR only — never push directly to `main`:
   ```bash
   gh pr merge <number> --merge --delete-branch
   ```

## Validation checklist

Run these from the repo root before merging. Build the frontend first: the backend compiles it in, so the cargo
commands fail without it.

- `npm ci --prefix frontend && npm run build --prefix frontend`
- `cargo fmt --manifest-path backend/Cargo.toml --check`
- `cargo clippy --manifest-path backend/Cargo.toml --all-targets --locked -- -D warnings`
- `cargo test --manifest-path backend/Cargo.toml --locked`

`rustfmt` and `clippy` can be added with `rustup component add rustfmt clippy`. The Checks workflow runs the same
steps on every pull request.

## Release checklist

1. Confirm `main` is up to date and the validation checks pass.
2. Create and push an annotated version tag:
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z" && git push origin vX.Y.Z
   ```
3. Verify the release workflow publishes the Docker image and creates the release with the Linux, macOS and
   Windows downloads attached. Open the downloads you can: nothing tests them automatically.

## Commit message style

Use concise Conventional Commit prefixes:

- `feat: ...`
- `fix: ...`
- `chore: ...`
- `refactor: ...`
- `docs: ...`

## Scope guidelines

- Keep PRs small and focused.
- Avoid mixing unrelated backend/frontend refactors in one PR.
- Prefer follow-up PRs over large, multi-purpose changes.
