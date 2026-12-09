export const REPO = 'rodrigocnascimento/pocketvault'
export const REPO_URL = `https://github.com/${REPO}`
export const RELEASES_URL = `${REPO_URL}/releases/latest`
/** Versão mostrada enquanto a API do GitHub não responde (ou se o repositório for privado). */
export const FALLBACK_VERSION = 'v0.3.1'

export const asset = (file: string) => `${import.meta.env.BASE_URL}${file}`
