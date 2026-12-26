mod db;
mod errors;
mod models;
mod routes;
mod state;

use actix_web::{
    http::{header, Method},
    web, App, HttpRequest, HttpResponse, HttpServer, ResponseError,
};
use rust_embed::RustEmbed;
use state::AppState;
use std::fs;
use std::path::Path;

/// The built frontend (`frontend/dist`), compiled into the binary, so there is nothing to deploy beside it.
/// A release build needs `frontend/dist` to exist (build the frontend first). A debug build reads the folder
/// from disk instead, so a rebuilt frontend shows up without recompiling.
#[derive(RustEmbed)]
#[folder = "../frontend/dist"]
struct Frontend;

/// True when the request's `If-None-Match` names this ETag (or is `*`), so the browser's copy is still good.
fn not_modified(req: &HttpRequest, etag: &str) -> bool {
    req.headers()
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        .map(|wanted| {
            wanted
                .split(',')
                .map(|tag| tag.trim().trim_start_matches("W/"))
                .any(|tag| tag == "*" || tag == etag)
        })
        .unwrap_or(false)
}

/// One embedded file. Hashed files under /assets/ never change, so they are cached for a year. Everything else
/// (the page, the service worker, the manifest, icons) must be revalidated each time, which the ETag makes cheap;
/// the service worker in particular must never be held back by a browser or proxy cache, or updates stall.
fn embedded_file(req: &HttpRequest, path: &str) -> Option<HttpResponse> {
    let file = Frontend::get(path)?;
    let etag = format!(
        "\"{}\"",
        file.metadata
            .sha256_hash()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>()
    );
    let cache_control = if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };

    if not_modified(req, &etag) {
        return Some(
            HttpResponse::NotModified()
                .insert_header((header::ETAG, etag))
                .insert_header((header::CACHE_CONTROL, cache_control))
                .finish(),
        );
    }

    let body = match file.data {
        std::borrow::Cow::Borrowed(bytes) => web::Bytes::from_static(bytes),
        std::borrow::Cow::Owned(bytes) => web::Bytes::from(bytes),
    };
    Some(
        HttpResponse::Ok()
            .content_type(file.metadata.mimetype())
            .insert_header((header::ETAG, etag))
            .insert_header((header::CACHE_CONTROL, cache_control))
            .body(body),
    )
}

/// Everything that is not /api: the embedded frontend. A browser navigation to an app route gets the page; a
/// request that names a file which does not exist, or that does not ask for HTML, gets a 404.
async fn frontend(req: HttpRequest) -> HttpResponse {
    if req.method() != Method::GET && req.method() != Method::HEAD {
        return HttpResponse::MethodNotAllowed()
            .insert_header((header::ALLOW, "GET, HEAD"))
            .finish();
    }

    let path = req.path().trim_start_matches('/');
    if let Some(response) = embedded_file(&req, if path.is_empty() { "index.html" } else { path }) {
        return response;
    }

    let accepts_html = req
        .headers()
        .get(header::ACCEPT)
        .and_then(|value| value.to_str().ok())
        .map(|accept| accept.contains("text/html"))
        .unwrap_or(false);

    if accepts_html && !path.contains('.') {
        if let Some(response) = embedded_file(&req, "index.html") {
            return response;
        }
    }
    HttpResponse::NotFound().body("not found")
}

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    let db_path = "data/todos.db";

    if let Some(parent) = Path::new(db_path).parent() {
        fs::create_dir_all(parent)?;
    }
    let conn = db::open_db(db_path)
        .map_err(|e| std::io::Error::other(format!("failed to open database: {}", e)))?;
    db::seed_if_empty(&conn)
        .map_err(|e| std::io::Error::other(format!("failed to seed database: {}", e)))?;

    let (broadcaster, _rx) = tokio::sync::broadcast::channel::<(u64, String)>(100);

    let app_state = AppState::new(conn, broadcaster);

    let addr = ("0.0.0.0", 3000);
    eprintln!("starting energy todo backend on {}:{}", addr.0, addr.1);

    let json_config = web::JsonConfig::default()
        .limit(16 * 1024)
        .error_handler(|err, _req| {
            let app_err = match err {
                actix_web::error::JsonPayloadError::OverflowKnownLength { .. }
                | actix_web::error::JsonPayloadError::Overflow { .. } => {
                    crate::errors::AppError::PayloadTooLarge
                }
                _ => crate::errors::AppError::BadRequest,
            };
            actix_web::error::InternalError::from_response(err, app_err.error_response()).into()
        });

    HttpServer::new(move || {
        App::new()
            .app_data(web::Data::new(app_state.clone()))
            .app_data(json_config.clone())
            .service(web::scope("/api").configure(routes::configure_api))
            // everything else is the frontend, embedded in the binary
            .default_service(web::to(frontend))
    })
    .bind(addr)?
    .run()
    .await
}
