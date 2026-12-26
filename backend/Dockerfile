# syntax=docker/dockerfile:1.7

# Stage 1 — build the React frontend
FROM node:26-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --silent --no-audit --no-fund
COPY frontend/vite.config.js frontend/index.html ./
COPY frontend/public ./public
COPY frontend/src ./src
RUN npm run build

# Stage 2 — build the Rust backend, with the built frontend compiled into the binary.
# The cache mounts keep downloaded crates and compiled dependencies between builds, so only changed code is
# rebuilt; the binary is copied out in the same step because a cache mount is not part of the image.
FROM rust:1.100-slim AS backend-builder
WORKDIR /app/backend
COPY backend/Cargo.toml backend/Cargo.lock backend/build.rs ./
COPY backend/src ./src
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist
RUN --mount=type=cache,target=/usr/local/cargo/registry \
	--mount=type=cache,target=/app/backend/target \
	cargo build --release --locked && \
	cp target/release/energy_todo_backend /usr/local/bin/energy_todo_backend

# Stage 3 — minimal runtime image
FROM debian:trixie-slim
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates gosu \
	&& rm -rf /var/lib/apt/lists/* \
	&& groupadd --system app \
	&& useradd --system --create-home --gid app --uid 10001 app
WORKDIR /app
COPY --from=backend-builder /usr/local/bin/energy_todo_backend ./energy_todo_backend
COPY backend/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN mkdir -p /app/data \
	&& chmod +x /usr/local/bin/entrypoint.sh \
	&& chmod -R a+rX /app \
	&& chown -R app:app /app/data
VOLUME ["/app/data"]
EXPOSE 3000
ENV RUST_LOG=info
# No USER line: the entrypoint drops privileges after fixing /app/data
ENTRYPOINT ["entrypoint.sh"]
CMD ["./energy_todo_backend"]