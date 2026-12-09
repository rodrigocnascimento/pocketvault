// Operações de arquivo usadas pelo front. Todas recebem caminhos absolutos.

use serde::Serialize;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant, UNIX_EPOCH};
use tauri::ipc::{Channel, Response};
use tauri::State;

/// Sufixo do arquivo temporário: o destino só aparece com o nome real depois de completo.
const PART_SUFFIX: &str = ".pvpart";
const CANCELLED: &str = "CANCELLED";

fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> impl std::future::Future<Output = Result<T, String>> {
    async move { tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())? }
}

/// Mensagem de erro legível; disco cheio sempre contém "disk full" (o front pausa a fila).
fn io_err(ctx: &str, path: &Path, e: io::Error) -> String {
    let full = matches!(e.raw_os_error(), Some(112) | Some(39)) || e.kind() == io::ErrorKind::StorageFull;
    if full {
        format!("disk full: sem espaço no destino ao gravar {}", path.display())
    } else {
        format!("{ctx} {}: {e}", path.display())
    }
}

// ------------------------------------------------------------------ leitura

#[derive(Serialize)]
pub struct Entry {
    name: String,
    kind: &'static str,
    size: u64,
}

#[tauri::command]
pub async fn read_dir(path: String) -> Result<Vec<Entry>, String> {
    blocking(move || {
        let p = PathBuf::from(&path);
        let rd = fs::read_dir(&p).map_err(|e| io_err("Não consegui listar", &p, e))?;
        let mut out = Vec::new();
        for e in rd.flatten() {
            let Ok(md) = e.metadata() else { continue };
            let name = e.file_name().to_string_lossy().into_owned();
            if md.is_dir() {
                out.push(Entry { name, kind: "directory", size: 0 });
            } else if md.is_file() {
                out.push(Entry { name, kind: "file", size: md.len() });
            }
        }
        Ok(out)
    })
    .await
}

#[derive(Serialize)]
pub struct WalkFile {
    rel: String,
    name: String,
    size: u64,
}

#[derive(Serialize)]
pub struct WalkResult {
    files: Vec<WalkFile>,
    dirs: Vec<String>,
}

/// Varre recursivamente (ou só o 1º nível). `rel` sempre com '/'.
#[tauri::command]
pub async fn walk_dir(path: String, shallow: Option<bool>) -> Result<WalkResult, String> {
    let shallow = shallow.unwrap_or(false);
    blocking(move || {
        let root = PathBuf::from(&path);
        fs::read_dir(&root).map_err(|e| io_err("Não consegui listar", &root, e))?;
        let mut files = Vec::new();
        let mut dirs = Vec::new();
        let mut stack: Vec<(PathBuf, String)> = vec![(root, String::new())];
        while let Some((dir, prefix)) = stack.pop() {
            let Ok(rd) = fs::read_dir(&dir) else { continue };
            for e in rd.flatten() {
                let Ok(md) = e.metadata() else { continue };
                let name = e.file_name().to_string_lossy().into_owned();
                if name.ends_with(PART_SUFFIX) {
                    continue; // sobra de cópia interrompida
                }
                let rel = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
                if md.is_dir() {
                    dirs.push(rel.clone());
                    if !shallow {
                        stack.push((e.path(), rel));
                    }
                } else if md.is_file() {
                    files.push(WalkFile { rel, name, size: md.len() });
                }
            }
        }
        Ok(WalkResult { files, dirs })
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stat {
    size: u64,
    mtime: u64,
    is_dir: bool,
}

#[tauri::command]
pub async fn stat_path(path: String) -> Result<Option<Stat>, String> {
    blocking(move || {
        Ok(fs::metadata(&path).ok().map(|md| Stat {
            size: if md.is_dir() { 0 } else { md.len() },
            mtime: md.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0),
            is_dir: md.is_dir(),
        }))
    })
    .await
}

#[tauri::command]
pub async fn read_text(path: String) -> Result<String, String> {
    blocking(move || {
        let p = PathBuf::from(&path);
        let bytes = fs::read(&p).map_err(|e| io_err("Não consegui ler", &p, e))?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    })
    .await
}

/// Bytes de um arquivo (prévia de imagem/vídeo). Limite para não estourar a memória.
#[tauri::command]
pub async fn read_bytes(path: String) -> Result<Response, String> {
    let bytes = blocking(move || {
        let p = PathBuf::from(&path);
        let md = fs::metadata(&p).map_err(|e| io_err("Não consegui ler", &p, e))?;
        if md.len() > 256 * 1024 * 1024 {
            return Err(format!("Arquivo grande demais para prévia: {}", p.display()));
        }
        fs::read(&p).map_err(|e| io_err("Não consegui ler", &p, e))
    })
    .await?;
    Ok(Response::new(bytes))
}

// ------------------------------------------------------------------ escrita

fn part_path(dst: &Path) -> PathBuf {
    let mut s = dst.as_os_str().to_owned();
    s.push(PART_SUFFIX);
    PathBuf::from(s)
}

/// Grava num temporário, força para o disco e só então troca pelo nome final.
fn write_atomic(dst: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| io_err("Não consegui criar a pasta", parent, e))?;
    }
    let tmp = part_path(dst);
    let res = (|| {
        let mut f = File::create(&tmp).map_err(|e| io_err("Não consegui criar", &tmp, e))?;
        f.write_all(data).map_err(|e| io_err("Erro gravando", &tmp, e))?;
        f.sync_all().map_err(|e| io_err("Erro gravando", &tmp, e))?;
        drop(f);
        fs::rename(&tmp, dst).map_err(|e| io_err("Não consegui renomear para", dst, e))
    })();
    if res.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    res
}

#[tauri::command]
pub async fn write_text(path: String, text: String) -> Result<(), String> {
    blocking(move || write_atomic(Path::new(&path), text.as_bytes())).await
}

#[tauri::command]
pub async fn make_dirs(path: String) -> Result<(), String> {
    blocking(move || {
        let p = PathBuf::from(&path);
        fs::create_dir_all(&p).map_err(|e| io_err("Não consegui criar a pasta", &p, e))
    })
    .await
}

/// Nunca apaga a raiz de um drive nem pastas de 1º nível (ex.: "F:\psx" inteira só com recursive=false).
fn safe_to_remove(p: &Path, recursive: bool) -> bool {
    let normal = p.components().filter(|c| matches!(c, Component::Normal(_))).count();
    if p.components().any(|c| matches!(c, Component::ParentDir)) {
        return false;
    }
    if recursive { normal >= 2 } else { normal >= 1 }
}

#[tauri::command]
pub async fn remove_path(path: String, recursive: Option<bool>) -> Result<(), String> {
    let recursive = recursive.unwrap_or(false);
    blocking(move || {
        let p = PathBuf::from(&path);
        if !safe_to_remove(&p, recursive) {
            return Err(format!("Recusado: não apago {}", p.display()));
        }
        let md = fs::symlink_metadata(&p).map_err(|e| io_err("Não encontrei", &p, e))?;
        let r = if md.is_dir() {
            if recursive { fs::remove_dir_all(&p) } else { fs::remove_dir(&p) }
        } else {
            fs::remove_file(&p)
        };
        r.map_err(|e| io_err("Não consegui apagar", &p, e))
    })
    .await
}

/// Cópia de arquivo pequeno (backup de gamelist.xml / gamelist.db).
#[tauri::command]
pub async fn copy_small(from: String, to: String) -> Result<(), String> {
    blocking(move || {
        let src = PathBuf::from(&from);
        let data = fs::read(&src).map_err(|e| io_err("Não consegui ler", &src, e))?;
        write_atomic(Path::new(&to), &data)
    })
    .await
}

// ------------------------------------------------------------------ cópia de ROM/mídia

/// Controle da cópia em andamento (só há uma por vez).
#[derive(Default)]
pub struct CopyCtl {
    paused: AtomicBool,
    /// cópias com token <= este valor foram canceladas
    cancelled_upto: AtomicU64,
}

impl CopyCtl {
    fn cancelled(&self, token: u64) -> bool {
        self.cancelled_upto.load(Ordering::SeqCst) >= token
    }
}

#[tauri::command]
pub fn copy_pause(ctl: State<'_, CopyCtl>, paused: bool) {
    ctl.paused.store(paused, Ordering::SeqCst);
}

#[tauri::command]
pub fn copy_cancel(ctl: State<'_, CopyCtl>, token: u64) {
    ctl.cancelled_upto.fetch_max(token, Ordering::SeqCst);
}

struct CopyArgs {
    token: u64,
    src: PathBuf,
    dst: PathBuf,
    chunk: usize,
    limit_bps: u64,
}

fn copy_loop(ctl: &CopyCtl, a: &CopyArgs, input: &mut File, out: &mut File, progress: &Channel<u64>) -> Result<u64, String> {
    let mut buf = vec![0u8; a.chunk];
    let mut written: u64 = 0;
    // janela de medição para o limite de velocidade (reinicia depois de uma pausa)
    let mut t0 = Instant::now();
    let mut w0: u64 = 0;
    let mut last_emit = Instant::now();
    loop {
        if ctl.cancelled(a.token) {
            return Err(CANCELLED.into());
        }
        if ctl.paused.load(Ordering::SeqCst) {
            while ctl.paused.load(Ordering::SeqCst) {
                if ctl.cancelled(a.token) {
                    return Err(CANCELLED.into());
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            t0 = Instant::now();
            w0 = written;
        }
        let n = input.read(&mut buf).map_err(|e| io_err("Erro lendo", &a.src, e))?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n]).map_err(|e| io_err("Erro gravando", &a.dst, e))?;
        written += n as u64;
        if last_emit.elapsed() >= Duration::from_millis(100) {
            let _ = progress.send(written);
            last_emit = Instant::now();
        }
        if a.limit_bps > 0 {
            let expected = Duration::from_secs_f64((written - w0) as f64 / a.limit_bps as f64);
            let elapsed = t0.elapsed();
            if expected > elapsed {
                std::thread::sleep(expected - elapsed);
            }
        }
    }
    out.flush().map_err(|e| io_err("Erro gravando", &a.dst, e))?;
    out.sync_all().map_err(|e| io_err("Erro gravando", &a.dst, e))?;
    let _ = progress.send(written);
    Ok(written)
}

fn copy_blocking(ctl: &CopyCtl, a: CopyArgs, progress: Channel<u64>) -> Result<u64, String> {
    let mut input = File::open(&a.src).map_err(|e| io_err("Não consegui abrir", &a.src, e))?;
    let total = input.metadata().map_err(|e| io_err("Não consegui ler", &a.src, e))?.len();
    if let Some(parent) = a.dst.parent() {
        fs::create_dir_all(parent).map_err(|e| io_err("Não consegui criar a pasta", parent, e))?;
    }
    let tmp = part_path(&a.dst);
    let mut out = File::create(&tmp).map_err(|e| io_err("Não consegui criar", &tmp, e))?;
    let res = copy_loop(ctl, &a, &mut input, &mut out, &progress);
    drop(out);
    let written = match res {
        Ok(w) => w,
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            return Err(e);
        }
    };
    if written != total {
        let _ = fs::remove_file(&tmp);
        return Err(format!("Origem mudou durante a cópia: {} (esperado {total} bytes, lido {written})", a.src.display()));
    }
    if let Err(e) = fs::rename(&tmp, &a.dst) {
        let _ = fs::remove_file(&tmp);
        return Err(io_err("Não consegui renomear para", &a.dst, e));
    }
    let got = fs::metadata(&a.dst).map_err(|e| io_err("Não consegui conferir", &a.dst, e))?.len();
    if got != total {
        return Err(format!("Verificação falhou em {}: destino {got} bytes, origem {total} bytes", a.dst.display()));
    }
    Ok(written)
}

/// Copia um arquivo em blocos para `dst` (via temporário .pvpart). Devolve os bytes gravados.
/// Erro "CANCELLED" = cancelado (o temporário é apagado, o destino antigo fica intacto).
#[tauri::command]
pub async fn copy_file(
    app: tauri::AppHandle,
    token: u64,
    src: String,
    dst: String,
    chunk_bytes: Option<u64>,
    limit_bps: Option<u64>,
    on_progress: Channel<u64>,
) -> Result<u64, String> {
    use tauri::Manager;
    let chunk = chunk_bytes.unwrap_or(1 << 20).clamp(64 * 1024, 64 << 20) as usize;
    let args = CopyArgs { token, src: PathBuf::from(src), dst: PathBuf::from(dst), chunk, limit_bps: limit_bps.unwrap_or(0) };
    blocking(move || {
        let ctl = app.state::<CopyCtl>();
        copy_blocking(&ctl, args, on_progress)
    })
    .await
}
