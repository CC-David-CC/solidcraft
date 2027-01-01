//! Restricted backend for the account frame. No control port, filesystem or plugin fallback.
use serde_json::Value;

use crate::{Backend, call_tool, tool_definitions};

/// Keep the native schemas intact. The account host owns the three file lifecycle tools.
pub fn supported(name: &str) -> bool {
    matches!(name, "execute" | "inspect_design" | "measure" | "undo" | "redo" | "open" | "new_design" | "save")
}

// Only ordinary names and literal dimensions cross the account boundary. The
// engine will still check what exists in this design and whether it can move.
fn keys(value: &Value, names: &[&str]) -> bool {
    value.as_object().is_some_and(|obj| obj.len() == names.len() && names.iter().all(|k| obj.contains_key(*k)))
}

fn label(v: &Value) -> bool {
    v.as_str().is_some_and(|s| !s.is_empty() && s.len() <= 128 && s.trim() == s && s.chars().all(|ch| ch.is_alphanumeric() || " _-".contains(ch)))
}

fn identifier(v: &Value) -> bool {
    v.as_str().is_some_and(|s| {
        s.len() <= 64 && s.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_') && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    })
}

fn mm(v: &Value) -> Option<f64> {
    let number = v.as_str()?.strip_suffix(" mm")?;
    if number.len() > 24 || !number.strip_prefix('-').unwrap_or(number).chars().all(|c| c.is_ascii_digit() || c == '.') {
        return None;
    }
    number.parse::<f64>().ok().filter(|n| n.abs() <= 1e6)
}

fn bounded(v: &Value, low: f64, high: f64) -> bool {
    v.as_f64().is_some_and(|n| (low..=high).contains(&n))
}

fn list(v: &Value, max: usize, test: impl Fn(&Value) -> bool) -> bool {
    v.as_array().is_some_and(|a| !a.is_empty() && a.len() <= max && a.iter().all(test))
}

fn triple(v: &Value, limit: f64) -> bool {
    v.as_array().is_some_and(|a| a.len() == 3 && a.iter().all(|x| bounded(x, -limit, limit)))
}

// Bound the number of analytic cuts and sample density before calling the editor.
fn section(p: &Value) -> bool {
    (keys(p, &["bodies", "planes"]) || (keys(p, &["bodies", "planes", "sample_tolerance"]) && bounded(&p["sample_tolerance"], 0.01, 1e3)))
        && list(&p["bodies"], 8, label)
        && list(&p["planes"], 3, |plane| {
            keys(plane, &["plane", "at"]) && matches!(plane["plane"].as_str(), Some("XY" | "XZ" | "YZ")) && bounded(&plane["at"], -1e6, 1e6)
        })
}

fn probe(p: &Value) -> bool {
    keys(p, &["body", "at", "values", "method"])
        && label(&p["body"])
        && triple(&p["at"], 1e6)
        && p["method"] == "ray"
        && list(&p["values"], 3, |value| matches!(value.as_str(), Some("thickness" | "curvature" | "draft")))
}

// A read-only worst-case study of existing parameters. No formula language,
// sampling, saved studies or references to documents outside this session.
fn study(p: &Value) -> bool {
    let d = &p["definition"];
    keys(p, &["definition"])
        && keys(d, &["name", "variables", "measures"])
        && label(&d["name"])
        && list(&d["variables"], 8, |v| {
            let limits = &v["limits"]["deviations"];
            keys(v, &["id", "nominal", "limits"])
                && identifier(&v["id"])
                && keys(&v["nominal"], &["expression"])
                && identifier(&v["nominal"]["expression"])
                && keys(&v["limits"], &["deviations"])
                && keys(limits, &["lower", "upper"])
                && mm(&limits["lower"]).is_some()
                && mm(&limits["upper"]).is_some()
        })
        && list(&d["measures"], 4, |m| {
            let req = &m["requirement"];
            keys(m, &["id", "equation", "requirement", "reading"])
                && identifier(&m["id"])
                && m["reading"] == "diametral"
                && keys(&m["equation"], &["linear"])
                && list(&m["equation"]["linear"], 8, |term| {
                    keys(term, &["variable", "factor"]) && identifier(&term["variable"]) && bounded(&term["factor"], -1e3, 1e3)
                })
                && keys(req, &["lower", "upper", "target"])
                && ["lower", "upper", "target"].iter().all(|key| mm(&req[key]).is_some())
        })
}

// A single ramp on one named joint. Cap both integration steps and output
// instants, regardless of the time units or number of decimal places used.
fn motor_check(p: &Value) -> bool {
    let sim = &p["simulation"];
    let (Some(duration), Some(step), Some(interval)) = (sim["duration"].as_f64(), sim["step"].as_f64(), sim["output_interval"].as_f64()) else {
        return false;
    };
    let drive = &sim["drives"][0];
    let ramp = &drive["profile"];
    let axis = &p["axes"][0];
    let motor = &axis["motor"];
    let supply = &p["supply"];
    let currents = |part: &Value| bounded(&part["continuous_current"], 1e-9, 1e6) && bounded(&part["peak_current"], 1e-9, 1e6);
    keys(p, &["simulation", "axes", "supply"])
        && keys(sim, &["duration", "step", "output_interval", "gravity", "drives"])
        && (0.001..=10.0).contains(&duration)
        && (duration / 500.0..=duration).contains(&step)
        && (duration / 100.0..=duration).contains(&interval)
        && triple(&sim["gravity"], 1e3)
        && list(&sim["drives"], 1, |d| keys(d, &["joint", "profile"]))
        && label(&drive["joint"])
        && keys(ramp, &["type", "duration", "from", "to"])
        && ramp["type"] == "ramp"
        && ramp["duration"].as_f64() == Some(duration)
        && bounded(&ramp["from"], -3600.0, 3600.0)
        && bounded(&ramp["to"], -3600.0, 3600.0)
        && list(&p["axes"], 1, |a| keys(a, &["joint", "source", "load_includes_rotor_inertia", "motor"]))
        && axis["joint"] == drive["joint"]
        && axis["source"] == "drive"
        && axis["load_includes_rotor_inertia"].is_boolean()
        && keys(motor, &["name", "torque_constant", "back_emf_constant", "resistance", "continuous_current", "peak_current", "rotor_inertia"])
        && label(&motor["name"])
        && ["torque_constant", "back_emf_constant", "resistance"].iter().all(|key| bounded(&motor[key], 1e-9, 1e6))
        && bounded(&motor["rotor_inertia"], 0.0, 1e6)
        && currents(motor)
        && keys(supply, &["accepts_regeneration", "voltage", "continuous_current", "peak_current"])
        && supply["accepts_regeneration"].is_boolean()
        && bounded(&supply["voltage"], 1e-6, 1e6)
        && currents(supply)
}

fn permitted(command: &str, p: &Value) -> bool {
    let Some(fields) = p.as_object() else { return false };
    let point = |v: &Value| v.as_array().is_some_and(|xy| xy.len() == 2 && xy.iter().all(|x| x.as_f64().is_some_and(|n| n.abs() <= 1e9)));
    let distance = |v: &Value| v.as_f64().is_some_and(|n| n > 0.0 && n <= 1e6);
    match command {
        "parameters.list" | "measurement.list" | "annotation.datum_system.list" => fields.is_empty(),
        "parameters.change" => keys(p, &["name", "expression"]) && identifier(&p["name"]) && mm(&p["expression"]).is_some_and(|n| n > 0.0),
        "joint.list" => keys(p, &["summary"]) && p["summary"] == true,
        "joint.edit" => keys(p, &["joint", "reverse", "quiet"]) && label(&p["joint"]) && p["reverse"].is_boolean() && p["quiet"] == true,
        "joint.drive" => keys(p, &["joint", "value", "quiet"]) && label(&p["joint"]) && bounded(&p["value"], -3600.0, 3600.0) && p["quiet"] == true,
        "inspect.section.curves" => section(p),
        "inspect.value_at" => probe(p),
        "tolerance.study.evaluate" => study(p),
        "motion.motor_check" => motor_check(p),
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
