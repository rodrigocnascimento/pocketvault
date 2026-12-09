// "Baixar" um texto no app desktop: abre o "Salvar como" do Windows e grava pelo backend.

import { save } from '@tauri-apps/plugin-dialog';
import { fsb } from '../fs/access';

/** true = salvou; false = cancelado. */
export async function saveTextAs(fileName: string, text: string): Promise<boolean> {
  const path = await save({ defaultPath: fileName, filters: [{ name: 'XML', extensions: ['xml'] }] });
  if (!path) return false;
  await fsb().writeText(path, text);
  return true;
}
