#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

#[cfg(windows)]
mod desktop04;
#[cfg(windows)]
mod oauth;
#[cfg(windows)]
mod verify;
fn main() {
    #[cfg(windows)]
    desktop04::run();
    #[cfg(not(windows))]
    ai_command_nexus_lib::run();
}
