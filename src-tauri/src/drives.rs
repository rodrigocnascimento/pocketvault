// Drives do Windows: letra, rótulo, tipo, capacidade e espaço livre.

use serde::Serialize;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub root: String,
    pub label: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub total_bytes: u64,
    pub free_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceInfo {
    pub total_bytes: u64,
    pub free_bytes: u64,
}

#[cfg(windows)]
mod win {
    use super::*;
    use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW};
    use windows_sys::Win32::System::Diagnostics::Debug::{SetErrorMode, SEM_FAILCRITICALERRORS, SEM_NOOPENFILEERRORBOX};

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Leitor de cartão vazio não deve abrir a caixa "Não há disco na unidade".
    pub fn silence_no_disk_dialogs() {
        unsafe {
            SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX);
        }
    }

    pub fn space(root: &str) -> Option<SpaceInfo> {
        let w = wide(root);
        let (mut avail, mut total, mut free) = (0u64, 0u64, 0u64);
        let ok = unsafe { GetDiskFreeSpaceExW(w.as_ptr(), &mut avail, &mut total, &mut free) };
        if ok == 0 || total == 0 {
            return None;
        }
        // "disponível para o usuário" é o que realmente dá para gravar
        Some(SpaceInfo { total_bytes: total, free_bytes: avail })
    }

    fn label(root: &str) -> String {
        let w = wide(root);
        let mut buf = [0u16; 261];
        let ok = unsafe {
            GetVolumeInformationW(
                w.as_ptr(),
                buf.as_mut_ptr(),
                buf.len() as u32,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                0,
            )
        };
        if ok == 0 {
            return String::new();
        }
        let n = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..n])
    }

    fn kind(root: &str) -> &'static str {
        match unsafe { GetDriveTypeW(wide(root).as_ptr()) } {
            2 => "Removable",
            3 => "Fixed",
            4 => "Network",
            5 => "CD-ROM",
            6 => "RAM",
            _ => "",
        }
    }

    pub fn list() -> Vec<DriveInfo> {
        let mask = unsafe { GetLogicalDrives() };
        let mut out = Vec::new();
        for i in 0..26u32 {
            if mask & (1 << i) == 0 {
                continue;
            }
            let root = format!("{}:\\", (b'A' + i as u8) as char);
            let k = kind(&root);
            if k.is_empty() {
                continue;
            }
            if let Some(sp) = space(&root) {
                out.push(DriveInfo { label: label(&root), kind: k.to_string(), root, total_bytes: sp.total_bytes, free_bytes: sp.free_bytes });
            }
        }
        out
    }
}

#[cfg(windows)]
pub use win::silence_no_disk_dialogs;

#[cfg(windows)]
fn list_impl() -> Vec<DriveInfo> {
    win::list()
}
#[cfg(not(windows))]
fn list_impl() -> Vec<DriveInfo> {
    Vec::new()
}

#[cfg(windows)]
fn space_impl(root: &str) -> Option<SpaceInfo> {
    win::space(root)
}
#[cfg(not(windows))]
fn space_impl(_root: &str) -> Option<SpaceInfo> {
    None
}

#[tauri::command]
pub async fn list_drives() -> Result<Vec<DriveInfo>, String> {
    tauri::async_runtime::spawn_blocking(list_impl).await.map_err(|e| e.to_string())
}

/// Espaço de um drive. `root` pode ser a raiz ("F:\") ou qualquer pasta dentro dele.
#[tauri::command]
pub async fn drive_info(root: String) -> Result<SpaceInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        space_impl(&root).ok_or_else(|| format!("Drive {root} não encontrado (cartão removido?)"))
    })
    .await
    .map_err(|e| e.to_string())?
}
