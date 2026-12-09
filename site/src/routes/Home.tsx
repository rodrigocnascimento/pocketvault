import { asset, REPO_URL } from '../config'
import { useLatestRelease, type Release } from '../release'
import { Brand, Nav } from '../components/Nav'
import { QueueDemo } from '../components/QueueDemo'
import { WindowsIcon } from '../components/WindowsIcon'
import { GitHubIcon } from '../components/GitHubIcon'
import { FAQ, FEATURES, SAFETY, STEPS } from '../content'

function releaseNote(r: Release) {
  const parts = [r.version, 'gratuito']
  if (r.sizeMB) parts.push(`${Math.round(r.sizeMB)} MB`)
  if (r.publishedAt) parts.push(`lançada em ${r.publishedAt.toLocaleDateString('pt-BR')}`)
  return parts.join(' · ')
}

export function Home() {
  const release = useLatestRelease()

  return (
    <>
      <Nav release={release} />

      <header className="band hero" id="topo">
        <div className="top">
          <img className="logo" src={asset('logo.webp')} alt="Logo do PocketVault: um portátil dentro de um escudo com um cartão SD e um cadeado" />
          <div>
            <h1>Pocket<b>Vault</b></h1>
            <p className="tag">Seu backup gigante de ROMs, do jeito certo no cartão do R36S.</p>
            <p className="lead">
              Escolha os jogos com capa, vídeo e sinopse, mande para uma fila que copia devagar e confere cada arquivo, e saia com um <code>gamelist.xml</code> limpo. Tudo no seu PC, sem internet.
            </p>
            <div className="cta">
              <a className="btn pri" href={release.downloadUrl}>
                <WindowsIcon />
                Baixar para Windows
              </a>
              <a className="btn" href="#como">Ver como funciona</a>
              <span className="ver">{releaseNote(release)}</span>
            </div>
          </div>
        </div>

        <div className="shot">
          <div className="win">
            <div className="bar"><i /><i /><i /><span>PocketVault</span></div>
            <img src={asset('app.webp')} width={1400} height={900} alt="Tela principal do PocketVault: lista de sistemas à esquerda, tabela de jogos de PlayStation no centro e a prévia do jogo com capa e vídeo à direita" />
          </div>
          <QueueDemo />
        </div>
      </header>

      <section className="band pain">
        <div className="wrap split">
          <div>
            <h2>25 mil jogos no PC. Um cartão de 64 GB no bolso.</h2>
            <p className="lead" style={{ marginTop: 16 }}>
              Copiar pelo Explorador é lento de organizar, fácil de lotar o cartão e deixa o <code>gamelist.xml</code> bagunçado. O PocketVault foi feito para escolher bem, copiar com calma e nunca passar do espaço que o cartão tem.
            </p>
          </div>
          <div className="vs" aria-hidden="true">
            <div className="vrow"><small>Backup no PC</small><div className="vbar big">C:\EASYROMS · 61 sistemas</div></div>
            <div className="vrow"><small>Cartão SD</small><div className="vbar sd">F:\</div></div>
            <p className="vnote">O app mostra quanto a seleção ocupa e quanto sobra no cartão antes de copiar qualquer coisa.</p>
          </div>
        </div>
      </section>

      <section className="band feats" id="recursos">
        <div className="wrap">
          <h2>Tudo que você precisa para montar o cartão</h2>
          <div className="grid">
            {FEATURES.map((f) => (
              <article className="f" key={f.title}>
                {f.icon}
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="band safe" id="seguranca">
        <div className="wrap split">
          <div>
            <h2>Feito por quem já corrompeu um cartão</h2>
            <p className="lead" style={{ marginTop: 16 }}>
              Cartões baratos e leitores USB simples não gostam de pressa. A fila do PocketVault foi desenhada para gravar com calma e parar antes de dar problema.
            </p>
            <ul className="checks">
              {SAFETY.map((s) => (
                <li key={s.title}><div><b>{s.title}</b><span>{s.text}</span></div></li>
              ))}
            </ul>
          </div>
          <div className="frame">
            <img src={asset('ajuda.webp')} width={1000} height={1400} loading="lazy" alt="Aba de Ajuda do PocketVault explicando as opções de ritmo e segurança da fila" />
          </div>
        </div>
      </section>

      <section className="band steps" id="como">
        <div className="wrap">
          <h2>Do backup ao console em quatro passos</h2>
          <ol className="ol">
            {STEPS.map((s) => (
              <li key={s.title}><h3>{s.title}</h3><p>{s.text}</p></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="band dl" id="baixar">
        <div className="wrap">
          <h2>Monte seu cartão hoje</h2>
          <p className="lead">O instalador para Windows sai a cada nova versão na página de Releases do GitHub.</p>
          <div className="cta">
            <a className="btn pri" href={release.downloadUrl}><WindowsIcon />Baixar {release.version}</a>
            <a className="btn" href={REPO_URL}><GitHubIcon />Ver o código no GitHub</a>
          </div>
          <ul className="req">
            <li>Windows 10 ou 11</li>
            <li>R36S ou portátil com EmulationStation</li>
            <li>Funciona offline</li>
          </ul>
        </div>
      </section>

      <section className="band faq" id="faq">
        <div className="wrap">
          <h2>Dúvidas comuns</h2>
          <div style={{ marginTop: 24 }}>
            {FAQ.map((f) => (
              <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>
            ))}
          </div>
        </div>
      </section>

      <footer>
        <div className="wrap">
          <Brand />
          <span>Projeto independente, sem ligação com os fabricantes dos consoles.</span>
          <a className="btn sm" href={REPO_URL}><GitHubIcon />GitHub</a>
        </div>
      </footer>
    </>
  )
}
