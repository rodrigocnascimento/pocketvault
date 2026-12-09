import { useQuery } from '@tanstack/react-query'
import { FALLBACK_VERSION, RELEASES_URL, REPO } from './config'

type GhAsset = { name: string; browser_download_url: string; size: number }
type GhRelease = { tag_name: string; html_url: string; published_at: string; assets: GhAsset[] }

export type Release = {
  version: string
  /** Link direto do instalador, ou a página da Release quando não houver .exe/.msi. */
  downloadUrl: string
  pageUrl: string
  fileName?: string
  sizeMB?: number
  publishedAt?: Date
}

const fallback: Release = { version: FALLBACK_VERSION, downloadUrl: RELEASES_URL, pageUrl: RELEASES_URL }

async function fetchLatest(): Promise<Release> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  const r = (await res.json()) as GhRelease
  const installer =
    r.assets.find((a) => /setup.*\.exe$/i.test(a.name)) ??
    r.assets.find((a) => /\.exe$/i.test(a.name)) ??
    r.assets.find((a) => /\.msi$/i.test(a.name))
  return {
    version: r.tag_name,
    pageUrl: r.html_url,
    downloadUrl: installer?.browser_download_url ?? r.html_url,
    fileName: installer?.name,
    sizeMB: installer ? installer.size / 1048576 : undefined,
    publishedAt: new Date(r.published_at),
  }
}

/** Última Release do GitHub. Sem rede ou com repositório privado, cai no link da página de Releases. */
export function useLatestRelease(): Release {
  const q = useQuery({ queryKey: ['latest-release'], queryFn: fetchLatest, staleTime: 10 * 60_000, retry: 1 })
  return q.data ?? fallback
}
