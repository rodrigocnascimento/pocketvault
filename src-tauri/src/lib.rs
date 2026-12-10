// Backend nativo do PocketVault: tudo que toca o disco fica aqui.
//
// O front (src/fs/tauriBackend.ts) chama estes comandos com caminhos absolutos reais
// (ex.: "C:\EASYROMS\psx", "F:\psx"). A fila continua no front, um arquivo por vez;
// cada arquivo é copiado aqui em blocos, com pausa, cancelamento e limite de velocidade.

mod drives;
mod fsops;

pub fn run() {
    #[cfg(windows)]
    drives::silence_no_disk_dialogs();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(fsops::CopyCtl::default())
        .invoke_handler(tauri::generate_handler![
            drives::list_drives,
            drives::drive_info,
            fsops::read_dir,
            fsops::walk_dir,
            fsops::stat_path,
            fsops::read_text,
            fsops::read_bytes,
            fsops::write_text,
            fsops::make_dirs,
            fsops::remove_path,
            fsops::copy_small,
            fsops::copy_file,
            fsops::copy_pause,
            fsops::copy_cancel,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o PocketVault");
}
