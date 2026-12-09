import { asset } from '../config'
import type { Release } from '../release'

export function Brand() {
  return (
    <a className="brand" href="#topo">
      <img src={asset('favicon.png')} alt="" />
      <span>Pocket<b>Vault</b></span>
    </a>
  )
}

export function Nav({ release }: { release: Release }) {
  return (
    <nav>
      <div className="wrap">
        <Brand />
        <div className="links">
          <a href="#recursos">Recursos</a>
          <a href="#seguranca">Segurança</a>
          <a href="#como">Como usar</a>
          <a href="#faq">Dúvidas</a>
          <a className="btn pri sm" href={release.downloadUrl}>
            Baixar
          </a>
        </div>
      </div>
    </nav>
  )
}
