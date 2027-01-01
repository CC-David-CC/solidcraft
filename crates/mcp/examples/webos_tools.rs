//! Emit just the account subset of the real server's tools/list response.
use serde_json::json;
use solidcraft_mcp::{Headless, Server, webos};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    solidcraft_engine_app::install();
    let mut server = Server::new(Box::new(Headless::default()));
    let reply = server.handle(json!({"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}})).ok_or("No reply")?;
    let tools = reply["result"]["tools"].as_array().ok_or("No tools")?;
    let enabled: Vec<_> = tools.iter().filter(|t| t["name"].as_str().is_some_and(webos::supported)).collect();
    serde_json::to_writer(std::io::stdout(), &enabled)?;
    Ok(())
}
