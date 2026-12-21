//! Explicit desktop mode for clients which start their MCP servers before a user asks for a design.
//! Listing tools must never open a window. The first operation needs the actual app.
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::Value;
use solidcraft_engine::schema::ParamCheck;
use solidcraft_mcp::{Backend, Remote};

/// Recognise this as an explicit choice. Never fall back to a different document backend.
pub(super) fn requested(args: &[String]) -> Result<bool, String> {
    if !args.iter().any(|arg| arg == "--when-closed") {
        return Ok(false);
    }
    if super::flag(args, "--when-closed") != Some("launch") || args.iter().filter(|a| *a == "--when-closed").count() != 1 {
        return Err("mcp: use --when-closed launch to start the desktop app on demand".into());
    }
    if args.iter().any(|arg| matches!(arg.as_str(), "--in" | "--connect" | "--headless" | "--token" | "--render-gpu")) {
        return Err("mcp: --when-closed launch cannot be combined with --in, --connect, --headless, --token or --render-gpu".into());
    }
    Ok(true)
}

pub(super) struct Desktop {
    level: ParamCheck,
    remote: Option<Remote>,
    starting: Option<Child>,
}

impl Desktop {
    pub(super) fn new(level: ParamCheck) -> Self {
        Self { level, remote: None, starting: None }
    }

    fn launch(&mut self) -> Result<u16, String> {
        if let Some(port) = super::discover_app() {
            return Ok(port);
        }
        // Only the matching installation can supply the executable. No shell or PATH lookup.
        if self.starting.is_none() {
            let cli = std::env::current_exe().map_err(|e| format!("Cannot locate solidcraft-cli: {e}"))?;
            let app = cli.with_file_name(format!("solidcraft{}", std::env::consts::EXE_SUFFIX));
            let mut command = Command::new(app);
            // Linux MCP clients such as QCodex stop the server's process group at
            // disconnect. The user's editor can hold unsaved work past that point.
            #[cfg(target_os = "linux")]
            std::os::unix::process::CommandExt::process_group(&mut command, 0);
            let child = command
                .args(["--control", "0"])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| format!("Cannot start SolidCraft beside solidcraft-cli: {e}"))?;
            self.starting = Some(child);
        }
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(15) {
            if let Some(child) = &mut self.starting
                && let Some(status) = child.try_wait().map_err(|e| format!("Cannot check SolidCraft startup: {e}"))?
            {
                self.starting = None;
                return Err(format!("SolidCraft exited before the desktop was ready ({status}). Check the display."));
            }
            if let Some(port) = super::discover_app() {
                return Ok(port);
            }
            std::thread::sleep(Duration::from_millis(75));
        }
        Err("SolidCraft has not opened its control channel. Check the window and try again.".into())
    }

    fn attach(&mut self) -> Result<&mut Remote, String> {
        if self.remote.is_none() {
            let port = self.launch()?;
            // Use normal app authentication, scope and parameter checks. Keep one binding.
            let remote = Remote::connect(&format!("127.0.0.1:{port}")).map_err(|e| format!("Cannot connect to SolidCraft: {e}"))?;
            self.remote = Some(remote.with_param_check(self.level));
            if let Some(mut window) = self.starting.take() {
                // The user owns the window. It can outlive the MCP server.
                let _ = std::thread::Builder::new().name("solidcraft-window".into()).spawn(move || {
                    let _ = window.wait();
                });
            }
        }
        self.remote.as_mut().ok_or_else(|| "SolidCraft is unavailable".to_owned())
    }
}

impl Backend for Desktop {
    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        self.attach()?.call(method, params)
    }
    fn has_ui(&self) -> bool {
        true
    }
    fn describe(&self) -> String {
        self.remote.as_ref().map_or_else(|| "SolidCraft desktop, opened on the first design operation".to_owned(), Backend::describe)
    }
    fn supports_plugin_tools(&mut self) -> bool {
        self.remote.as_mut().is_some_and(Backend::supports_plugin_tools)
    }
    fn param_check(&self) -> ParamCheck {
        self.level
    }
    fn app_options(&mut self) -> Result<Option<Value>, String> {
        self.remote.as_mut().ok_or_else(|| "no app yet".to_owned())?.app_options()
    }
    fn side_channel(&self) -> Option<Remote> {
        self.remote.as_ref().and_then(Backend::side_channel)
    }
}
