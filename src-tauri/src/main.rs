// SPDX-License-Identifier: EUPL-1.2
// Evita la finestra di console aggiuntiva su Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    terzo_gestionale_lib::run()
}
