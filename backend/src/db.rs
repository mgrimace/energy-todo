use crate::models::{Energy, NewTodo, Todo, UpdateTodo};
use rusqlite::{params, Connection, Result};
use std::time::{SystemTime, UNIX_EPOCH};

fn now_unix_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn energy_to_str(e: &Energy) -> &'static str {
    match e {
        Energy::High => "high",
        Energy::Medium => "medium",
        Energy::Low => "low",
    }
}

fn energy_from_str(s: &str) -> Energy {
    match s {
        "high" => Energy::High,
        "medium" => Energy::Medium,
        _ => Energy::Low,
    }
}

fn row_to_todo(row: &rusqlite::Row) -> rusqlite::Result<Todo> {
    let id: i64 = row.get(0)?;
    let title: String = row.get(1)?;
    let energy_str: String = row.get(2)?;
    let tags_json: String = row.get(3)?;
    let completed: i64 = row.get(4)?;
    let completed_at: Option<i64> = row.get(5)?;
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
    Ok(Todo {
        id: id as u64,
        title,
        energy: energy_from_str(&energy_str),
        tags,
        completed: completed != 0,
        completed_at: completed_at.map(|v| v as u64),
        parent_id: row.get::<_, Option<i64>>(6)?.map(|v| v as u64),
    })
}

pub fn open_db(path: &str) -> Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS todos (
             id       INTEGER PRIMARY KEY,
             title    TEXT    NOT NULL,
             energy   TEXT    NOT NULL,
             tags     TEXT    NOT NULL,
             completed INTEGER NOT NULL,
             completed_at INTEGER,
             position INTEGER NOT NULL
         );",
    )?;
    // Upgrade older databases in place.
    let has_parent: i64 = conn.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('todos') WHERE name = 'parent_id'",
        [],
        |r| r.get(0),
    )?;
    if has_parent == 0 {
        conn.execute("ALTER TABLE todos ADD COLUMN parent_id INTEGER", [])?;
    }
    Ok(conn)
}

/// Links or unlinks a subtask. Returns false if it would break the one-level rule.
pub fn set_parent(conn: &Connection, id: u64, parent_id: Option<u64>) -> Result<bool> {
    if let Some(parent) = parent_id {
        let valid: bool = conn.query_row(
            "SELECT ?1 != ?2
               AND EXISTS(SELECT 1 FROM todos WHERE id = ?2 AND completed = 0 AND parent_id IS NULL)
               AND NOT EXISTS(SELECT 1 FROM todos WHERE parent_id = ?1)",
            params![id as i64, parent as i64],
            |r| r.get(0),
        )?;
        if !valid {
            return Ok(false);
        }
    }
    conn.execute(
        "UPDATE todos SET parent_id = ?1 WHERE id = ?2",
        params![parent_id.map(|p| p as i64), id as i64],
    )?;
    Ok(true)
}

/// The tasks a new install starts with: title, energy, tags (as JSON) and whether it is already done.
const SAMPLE_TASKS: [(&str, &str, &str, bool); 6] = [
    (
        "Create a new task and assign it an energy cost",
        "low",
        r#"["startup"]"#,
        false,
    ),
    (
        r#"Battery Low? Knock out a "quick win""#,
        "low",
        r#"["tip"]"#,
        false,
    ),
    (
        r#"Feeling ok? Choose a "balanced" task"#,
        "medium",
        r#"["tip"]"#,
        false,
    ),
    (
        "Try swiping to complete this task",
        "medium",
        r#"["ui"]"#,
        false,
    ),
    (
        r#"Hyper focused? Select a "focused" task"#,
        "high",
        r#"["tip"]"#,
        false,
    ),
    ("this is a completed task", "high", "[]", true),
];
const SAMPLE_COMPLETED_AT: i64 = 1_735_000_000_000;

struct SeedRow {
    id: i64,
    title: String,
    energy: String,
    tags: String,
    completed: bool,
    completed_at: Option<i64>,
}

/// Inserts rows in the order given. Active and completed tasks each number their positions from 0.
fn insert_rows(conn: &Connection, rows: impl IntoIterator<Item = SeedRow>) -> Result<()> {
    let mut next_position = [0i64; 2];
    for row in rows {
        let position = &mut next_position[usize::from(row.completed)];
        conn.execute(
            "INSERT INTO todos (id, title, energy, tags, completed, completed_at, position)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                row.id,
                row.title,
                row.energy,
                row.tags,
                row.completed,
                row.completed_at,
                *position
            ],
        )?;
        *position += 1;
    }
    Ok(())
}

/// Tasks saved by the old JSON-file version of the app, if there are any.
fn legacy_rows() -> Option<Vec<SeedRow>> {
    let data = std::fs::read_to_string("data/todos.json").ok()?;
    let todos: Vec<serde_json::Value> = serde_json::from_str(&data).ok()?;
    let rows: Vec<SeedRow> = todos
        .iter()
        .map(|todo| SeedRow {
            id: todo["id"].as_u64().unwrap_or(0) as i64,
            title: todo["title"].as_str().unwrap_or("").to_string(),
            energy: todo["energy"].as_str().unwrap_or("medium").to_string(),
            tags: todo
                .get("tags")
                .map_or_else(|| "[]".to_string(), ToString::to_string),
            completed: todo["completed"].as_bool().unwrap_or(false),
            completed_at: todo["completedAt"].as_u64().map(|at| at as i64),
        })
        .collect();
    (!rows.is_empty()).then_some(rows)
}

/// Fills an empty database: with the old version's tasks when upgrading, so nothing is overwritten by samples,
/// and otherwise with the sample tasks.
pub fn seed_if_empty(conn: &Connection) -> Result<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM todos", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }

    if let Some(rows) = legacy_rows() {
        return insert_rows(conn, rows);
    }

    let samples = SAMPLE_TASKS.iter().zip(1..);
    insert_rows(
        conn,
        samples.map(|(&(title, energy, tags, completed), id)| SeedRow {
            id,
            title: title.to_string(),
            energy: energy.to_string(),
            tags: tags.to_string(),
            completed,
            completed_at: completed.then_some(SAMPLE_COMPLETED_AT),
        }),
    )
}

pub fn get_all_todos(conn: &Connection) -> Result<Vec<Todo>> {
    let mut stmt = conn.prepare(
        "SELECT id, title, energy, tags, completed, completed_at, parent_id
         FROM todos
         ORDER BY completed ASC, position ASC",
    )?;
    let rows = stmt.query_map([], row_to_todo)?.collect();
    rows
}

pub fn get_active_ids(conn: &Connection) -> Result<Vec<u64>> {
    let mut stmt =
        conn.prepare("SELECT id FROM todos WHERE completed = 0 ORDER BY position ASC")?;
    let rows = stmt
        .query_map([], |row| row.get::<_, i64>(0))?
        .map(|r| r.map(|id| id as u64))
        .collect();
    rows
}

pub fn create_todo(conn: &Connection, new_todo: &NewTodo) -> Result<Todo> {
    let max_id: i64 = conn.query_row("SELECT COALESCE(MAX(id), 0) FROM todos", [], |r| r.get(0))?;
    let id = max_id + 1;
    let tags_json = serde_json::to_string(&new_todo.tags).unwrap_or_else(|_| "[]".to_string());
    let energy = energy_to_str(&new_todo.energy);

    // New todos prepend (position 0); the client explicitly reorders
    // afterwards to honor the sooner/later placement choice.
    conn.execute(
        "UPDATE todos SET position = position + 1 WHERE completed = 0",
        [],
    )?;
    let position: i64 = 0;

    conn.execute(
        "INSERT INTO todos (id, title, energy, tags, completed, completed_at, position)
         VALUES (?1, ?2, ?3, ?4, 0, NULL, ?5)",
        params![id, new_todo.title, energy, tags_json, position],
    )?;

    Ok(Todo {
        id: id as u64,
        title: new_todo.title.clone(),
        energy: new_todo.energy.clone(),
        tags: new_todo.tags.clone(),
        completed: false,
        completed_at: None,
        parent_id: None,
    })
}

pub fn update_todo(conn: &Connection, id: u64, patch: &UpdateTodo) -> Result<Option<Todo>> {
    let id_i64 = id as i64;

    let result = conn.query_row(
        "SELECT title, energy, tags, completed, completed_at, position FROM todos WHERE id = ?1",
        params![id_i64],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, Option<i64>>(4)?,
                row.get::<_, i64>(5)?,
            ))
        },
    );

    let (curr_title, curr_energy, curr_tags, curr_completed, curr_completed_at, curr_position) =
        match result {
            Ok(v) => v,
            Err(rusqlite::Error::QueryReturnedNoRows) => return Ok(None),
            Err(e) => return Err(e),
        };

    let was_completed = curr_completed != 0;
    let new_title = patch.title.as_deref().unwrap_or(&curr_title).to_string();
    let new_energy_str = patch
        .energy
        .as_ref()
        .map(|e| energy_to_str(e).to_string())
        .unwrap_or(curr_energy);
    let new_tags_json = patch
        .tags
        .as_ref()
        .map(|t| serde_json::to_string(t).unwrap_or_else(|_| "[]".to_string()))
        .unwrap_or(curr_tags);
    let (new_completed, new_completed_at) = if let Some(c) = patch.completed {
        (c as i64, if c { Some(now_unix_millis()) } else { None })
    } else {
        (curr_completed, curr_completed_at)
    };
    let will_be_completed = new_completed != 0;

    // When completion status changes, move the todo to the front of its new group.
    let new_position = if was_completed != will_be_completed {
        if will_be_completed {
            // Completing: close the gap in active, prepend to completed.
            conn.execute(
                "UPDATE todos SET position = position - 1 WHERE completed = 0 AND position > ?1",
                params![curr_position],
            )?;
            conn.execute(
                "UPDATE todos SET position = position + 1 WHERE completed = 1",
                [],
            )?;
        } else {
            // Uncompleting: close the gap in completed, prepend to active.
            conn.execute(
                "UPDATE todos SET position = position - 1 WHERE completed = 1 AND position > ?1",
                params![curr_position],
            )?;
            conn.execute(
                "UPDATE todos SET position = position + 1 WHERE completed = 0",
                [],
            )?;
        }
        0
    } else {
        curr_position
    };

    conn.execute(
        "UPDATE todos
         SET title = ?1, energy = ?2, tags = ?3, completed = ?4, completed_at = ?5, position = ?6
         WHERE id = ?7",
        params![
            new_title,
            new_energy_str,
            new_tags_json,
            new_completed,
            new_completed_at,
            new_position,
            id_i64
        ],
    )?;

    let tags: Vec<String> = serde_json::from_str(&new_tags_json).unwrap_or_default();
    let parent_id: Option<i64> = conn.query_row(
        "SELECT parent_id FROM todos WHERE id = ?1",
        params![id_i64],
        |r| r.get(0),
    )?;
    Ok(Some(Todo {
        id,
        title: new_title,
        energy: energy_from_str(&new_energy_str),
        tags,
        completed: will_be_completed,
        completed_at: new_completed_at.map(|v| v as u64),
        parent_id: parent_id.map(|v| v as u64),
    }))
}

pub fn delete_todo(conn: &Connection, id: u64) -> Result<bool> {
    let id_i64 = id as i64;

    let result = conn.query_row(
        "SELECT completed, position FROM todos WHERE id = ?1",
        params![id_i64],
        |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)),
    );

    let (was_completed, position) = match result {
        Ok(v) => v,
        Err(rusqlite::Error::QueryReturnedNoRows) => return Ok(false),
        Err(e) => return Err(e),
    };

    conn.execute("DELETE FROM todos WHERE id = ?1", params![id_i64])?;

    // Subtasks of a deleted task are kept as ordinary tasks (ids can be reused).
    conn.execute(
        "UPDATE todos SET parent_id = NULL WHERE parent_id = ?1",
        params![id_i64],
    )?;

    // Close the gap left by the deleted row.
    if was_completed != 0 {
        conn.execute(
            "UPDATE todos SET position = position - 1 WHERE completed = 1 AND position > ?1",
            params![position],
        )?;
    } else {
        conn.execute(
            "UPDATE todos SET position = position - 1 WHERE completed = 0 AND position > ?1",
            params![position],
        )?;
    }

    Ok(true)
}

pub fn reorder_active(conn: &Connection, active_ids: &[u64]) -> Result<()> {
    for (pos, &id) in active_ids.iter().enumerate() {
        conn.execute(
            "UPDATE todos SET position = ?1 WHERE id = ?2 AND completed = 0",
            params![pos as i64, id as i64],
        )?;
    }
    Ok(())
}
