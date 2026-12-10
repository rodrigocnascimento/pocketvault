// Abre a página de novidades (changelog.html) numa janela própria; se já estiver aberta, só traz para a frente.
// `install` = abrir já instalando a versão encontrada na abertura do app.

import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

export async function openChangelog(install = false) {
  const existing = await WebviewWindow.getByLabel('changelog');
  if (existing) {
    await existing.unminimize().catch(() => {});
    await existing.setFocus();
    if (install) await existing.emit('changelog:install');
    return;
  }
  new WebviewWindow('changelog', {
    url: install ? 'changelog.html#instalar' : 'changelog.html',
    title: 'PocketVault · Novidades',
    width: 820,
    height: 760,
    minWidth: 520,
    minHeight: 400,
    center: true,
  });
}
