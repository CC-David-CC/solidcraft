//! Restricted backend for the account frame. No control port, filesystem or plugin fallback.
use serde_json::Value;

use crate::{Backend, call_tool, tool_definitions};

/// Keep the native schemas intact. The account host owns the three file lifecycle tools.
pub fn supported(name: &str) -> bool {
    matches!(name, "execute" | "inspect_design" | "measure" | "undo" | "redo" | "open" | "new_design" | "save")
}

fn permitted(command: &str, p: &Value) -> bool {
    let Some(fields) = p.as_object() else { return false };
    let point = |v: &Value| v.as_array().is_some_and(|xy| xy.len() == 2 && xy.iter().all(|x| x.as_f64().is_some_and(|n| n.abs() <= 1e9)));
    let distance = |v: &Value| v.as_f64().is_some_and(|n| n > 0.0 && n <= 1e6);
    match command {
        "sketch.create" => fields.len() == 1 && matches!(p["plane"].as_str(), Some("XY" | "YZ" | "XZ")),
        "sketch.rectangle.two_point" => fields.len() == 2 && point(&p["p0"]) && point(&p["p1"]),
        "solid.extrude" => fields.len() == 1 && distance(&p["distance"]),
        "timeline.edit" => {
            fields.len() == 2
                && p["feature"].as_u64().is_some_and(|id| id > 0)
                && p["set"].as_object().is_some_and(|set| set.len() == 1 && distance(&p["set"]["extent.distance"]))
        }
        "sketch.finish" | "view.front" | "view.isometric" | "edit.undo" | "edit.redo" => fields.is_empty(),
        _ => false,
    }
}

struct Account<F>(F);

impl<F: FnMut(&str, Value) -> Result<Value, String>> Backend for Account<F> {
    fn has_ui(&self) -> bool {
        true
    }

    fn describe(&self) -> String {
        "SolidCraft account design".into()
    }

    fn call(&mut self, method: &str, p: Value) -> Result<Value, String> {
        match method {
            "document.inspect" => (self.0)("document.inspect", p),
            "engine.execute" => {
                let command = p["command"].as_str().ok_or("Missing command")?;
                let params = &p["params"];
                if permitted(command, params) || matches!(command, "inspect.measure" | "sketch.inspect" | "joint.list") {
                    return (self.0)(command, params.clone());
                }
                Err("Unsupported account command or parameters".into())
            }
            _ => Err("Unsupported account method".into()),
        }
    }
}

/// Call synchronously after the host has consumed the exact request's admission.
/// The closure borrows the identified app for this call only.
pub fn dispatch(input: &Value, run: impl FnMut(&str, Value) -> Result<Value, String>) -> Result<Value, String> {
    let name = input["name"].as_str().ok_or("Missing tool")?;
    let args = &input["arguments"];
    if !supported(name) || matches!(name, "new_design" | "open" | "save") {
        return Err("Unsupported in-frame tool".into());
    }
    solidcraft_mcp_server::check_arguments(&tool_definitions(), name, args)?;
    if name == "execute" {
        let empty = serde_json::json!({});
        if !permitted(args["command"].as_str().unwrap_or_default(), args.get("params").unwrap_or(&empty)) {
            return Err("Unsupported account command or parameters".into());
        }
    }
    Ok(call_tool(&mut Account(run), name, args))
}
