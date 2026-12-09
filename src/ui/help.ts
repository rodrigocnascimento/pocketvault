// Abre a ajuda (help.html) numa janela própria; se já estiver aberta, só traz para a frente.

import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

export async function openHelp() {
  const existing = await WebviewWindow.getByLabel('help');
  if (existing) {
    await existing.unminimize().catch(() => {});
    await existing.setFocus();
    return;
  }
  new WebviewWindow('help', { url: 'help.html', title: 'PocketVault · Ajuda', width: 920, height: 820, minWidth: 560, minHeight: 400, center: true });
}
