// Drives e espaço livre, lidos direto pelo Rust (src-tauri/src/drives.rs).

import { invoke } from '@tauri-apps/api/core';

export interface DriveInfo {
  root: string;
  label: string;
  /** Removable, Fixed, Network… */
  type: string;
  totalBytes: number;
  freeBytes: number;
}

/** null = não deu para listar */
export async function listDrives(): Promise<DriveInfo[] | null> {
  try {
    return await invoke<DriveInfo[]>('list_drives');
  } catch {
    return null;
  }
}

export async function driveInfo(root: string): Promise<{ totalBytes: number; freeBytes: number }> {
  try {
    return await invoke('drive_info', { root });
  } catch (e) {
    throw new Error(String(e));
  }
}
