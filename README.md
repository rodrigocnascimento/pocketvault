<p align="center">
  <img src="docs/pocketvault-logo.jpg" alt="PocketVault" width="220" />
</p>

<h1 align="center">PocketVault</h1>

<p align="center">
  Gerenciador local de ROMs e mídias para o <b>R36S</b> e outros portáteis com EmulationStation.<br/>
  Copia jogos para o cartão SD <b>devagar, com segurança e com verificação</b>, e gera um <code>gamelist.xml</code> enxuto.
</p>

<p align="center"><code>v0.3.1</code> · app desktop para Windows (Tauri)</p>

---

## O que é

Quem tem um backup grande (ex.: `C:\EASYROMS`, com dezenas de milhares de jogos) e um cartão SD pequeno precisa escolher o que vai para o portátil. Copiar tudo pelo Explorador é lento de organizar, fácil de lotar o cartão e não deixa o `gamelist.xml` em ordem.

O PocketVault é um app desktop para Windows (feito com [Tauri](https://tauri.app)): a interface é web, e todo o trabalho de disco é feito em Rust. Nada vai para a internet. Com ele você:

- navega pelo backup inteiro com busca, filtros por sistema e prévia de capa, vídeo e sinopse;
- escolhe jogos soltos, vários de uma vez ou pastas inteiras;
- manda tudo para uma **fila de cópia controlada**, um arquivo por vez, com pausas, limite de velocidade, verificação de tamanho e pausar, retomar ou cancelar quando quiser;
- **nunca lota o cartão**: o espaço livre é lido do disco automaticamente, a cópia não começa se não couber e é conferida de novo antes de cada jogo;
- sai com um `gamelist.xml` limpo no cartão, só com os jogos e as mídias que realmente foram copiados.

## Requisitos

Para **usar**: Windows 10/11 com o WebView2 (já vem no Windows 11; o instalador baixa se faltar).

Para **desenvolver**:

- **Node.js 20 ou mais novo**.
- **Rust** estável (`rustup`, alvo `x86_64-pc-windows-msvc`).
- **Visual Studio Build Tools** com "Desenvolvimento para desktop com C++" (MSVC + Windows SDK).

## Como rodar

```powershell
npm install
npm run app      # abre o app em modo desenvolvimento (Vite + janela Tauri)
npm run dist     # gera o .exe e o instalador em src-tauri/target/release
```

| Comando | O que faz |
| --- | --- |
| `npm run app` | abre o app desktop em modo dev, com recarga automática do front |
| `npm run dist` | build de release: `src-tauri/target/release/pocketvault.exe` e o instalador NSIS em `src-tauri/target/release/bundle/nsis/` |
| `npm test` | testes de XML, varredura, fila, cache e espaço (FS simulado em memória) |
| `npm run typecheck` | confere os tipos do front |

A versão web (File System Access API no Chrome/Edge) ficou na `v0.1.0` (branch `main`).

### Instalador pelo GitHub Actions

O workflow `.github/workflows/build-windows.yml` (*Instalador Windows*) compila o app num Windows do GitHub, roda os testes e gera o instalador NSIS:

- **Tag `v*`** (ex.: `v0.3.1`): cria a Release no GitHub com o `PocketVault_<versão>_x64-setup.exe` anexado. A tag precisa ser igual à versão do `src-tauri/tauri.conf.json`, senão o build para.
- **Manual** (aba *Actions* → *Instalador Windows* → *Run workflow*): só compila e deixa o setup como artefato da execução.

```powershell
git push origin tauri
git tag v0.3.1
git push origin v0.3.1
```

## Primeiro uso, passo a passo

1. **Escolha a base** (ex.: `C:\EASYROMS`) na barra do topo. O app lê os sistemas e mostra uma sobreposição com o progresso enquanto isso. Da segunda vez em diante, a lista abre na hora a partir do cache.
2. **Escolha o alvo** (ex.: `F:\`, o cartão do R36S). O drive sai do próprio caminho, e o app lê a capacidade e o espaço livre.

   As pastas abrem pelo seletor nativo do Windows e ficam lembradas: na próxima vez o app já abre com a base e o alvo de antes (se o cartão não estiver inserido, use *↺ Reabrir* depois).
3. Em **🗂 Estrutura** dá para ver o que existe na base e falta no alvo, e criar as pastas que faltam.
4. **Selecione os jogos** na aba *1. Pastas e jogos*. Ela tem três colunas: à esquerda os **sistemas** (com busca *Filtrar console…*; os menos comuns ficam em *+ Outros sistemas*; clique na ★ ao passar o mouse para fixar um console nos **Favoritos**, no topo da lista), no centro a busca, os filtros de mídia e do que já está no alvo e a lista de jogos, e à direita o **preview** do jogo clicado (capa, vídeo, tamanho por tipo de arquivo, sinopse e a entrada que vai para o gamelist.xml). A barra de base e alvo pode ser recolhida no ▴ para sobrar mais altura para a lista. Use a checkbox, Shift+clique para um intervalo, ou ↑/↓ e espaço. O rodapé mostra o tamanho da seleção e quanto sobra no cartão.
5. Clique em **Adicionar à fila de cópia →** e vá para a aba *2. Fila & gamelist.xml*.
6. Ajuste o ritmo se quiser e clique em **▶ Iniciar cópia**. Para testar sem gravar nada, ligue o **dry-run**.
7. Ao terminar, pausar ou cancelar, o `gamelist.xml` de cada sistema é mesclado no cartão.

## Como funciona

### As duas abas

#### 1. Pastas e jogos

- Barra de pastas: base → alvo, com *Trocar* e *↺ Reabrir* (o ícone gira enquanto reabre).
- Lista virtualizada (aguenta dezenas de milhares de jogos), com indicadores `IMG` / `VID` / `WHL`, tamanho total (ROM + mídias) e se o jogo já está no alvo.
- Inspetor à direita: capa, vídeo, logo, sinopse, metadados e a lista exata de arquivos que serão copiados.
- Rodapé fixo: mídias a incluir (`IMG`, `VID`, `WHL`, `PDF`), espaço do cartão, *Limpar seleção* e *Adicionar à fila*. Em **Mais ações**: baixar o gamelist da seleção, recriar o gamelist do alvo, copiar a pasta inteira de um sistema (ex.: `bios`), reler uma pasta, reler a base inteira e remover jogos do alvo.

#### 2. Fila & gamelist.xml

- Iniciar, Pausar, Retomar e Cancelar, mais o progresso geral (jogos, dados, velocidade, tempo restante, arquivo atual).
- Lista de jobs com status (`pendente`, `copiando`, `verificado`, `pulado`, `erro`) e filtros.
- Abas laterais: **Ritmo e segurança** (pausas, MB/s, bloco, verificação, pular existentes, dry-run, modo mover) e **gamelist.xml** (prévia e download).

**Log**: fica num dock no rodapé da janela, nas duas abas. Clique na barra para abrir ou minimizar; minimizado, mostra a última mensagem e quantos erros houve.

### Cópia segura

- Um arquivo por vez, um jogo por vez: ROM e faixas primeiro, mídias depois. O `.cue`/`.m3u` entra por último, para o jogo só "aparecer" quando estiver completo.
- Cada arquivo é verificado pelo tamanho em bytes. Em caso de erro, o app tenta de novo uma vez.
- Cada arquivo é gravado num temporário (`nome.pvpart`), forçado para o disco (`fsync`) e só então renomeado para o nome final. Cancelar ou fechar no meio nunca deixa um arquivo pela metade com o nome real.
- A fila pausa sozinha se o disco encher, se acontecerem 3 erros seguidos (ex.: cartão removido) ou se o próximo jogo não couber.
- **Modo mover**: apaga da base só depois de verificar a cópia. Ele nunca volta ligado sozinho.

### Espaço do cartão (obrigatório)

O Rust lê capacidade e espaço livre direto do Windows (`GetDiskFreeSpaceExW`), junto com rótulo e tipo de cada drive.

- O drive do alvo vem do caminho escolhido (`F:\psx` → `F:\`). Se não der, escolha o drive na lista em **Espaço**.
- **A cópia não começa** sem o espaço conhecido, nem se a fila não couber em *livre − reserva* (10% por padrão).
- Antes de **cada jogo**, o espaço livre é relido. Se o próximo não couber ou o cartão sumir, a fila pausa.
- Se a listagem de drives falhar, aparece o modo manual como reserva.

### Cache da base

A varredura é feita em Rust, que já traz os tamanhos junto com a listagem. Depois da primeira leitura, o índice de cada sistema (nomes, tamanhos, `gamelist.xml` e `.cue/.m3u/.gdi`) fica no IndexedDB do app.

- Nas próximas vezes, a lista abre direto do cache, e cada sistema é conferido com o disco em segundo plano (*↻ Conferindo mudanças na base…*). A conferência só lista nomes e lê só o que é novo. A lista se atualiza sozinha e a seleção é mantida.
- **Mais ações → Reler a base inteira** ignora o cache. Trocar de pasta base apaga o cache antigo.
- Limitação: um arquivo trocado por outro **com o mesmo nome** passa despercebido pela conferência rápida. Nesse caso, use *Reler pasta da base*.

## Comandos (Mais ações)

O menu **Mais ações ▾** fica no rodapé da aba *1. Pastas e jogos*. Os comandos marcados com "escolha um sistema" só ficam ativos com um sistema escolhido na barra lateral (não em *Todos*).

### ⬇ Baixar gamelist.xml da seleção (dry-run)

- **O que faz:** monta o `gamelist.xml` só com os jogos selecionados (respeitando os botões `IMG`/`VID`/`WHL`/`PDF`) e abre o "Salvar como" do Windows. Um arquivo por sistema (`gamelist-psx.xml`...).
- **Quando usar:** para conferir o XML antes de copiar, ou para montar um gamelist à mão.
- **Risco:** nenhum. Não grava nada no cartão.

### ♻ Recriar gamelist.xml do alvo (escolha um sistema)

- **O que faz:** varre a pasta do sistema no cartão e monta um `gamelist.xml` novo com os jogos que **estão lá**. Nomes, sinopses e demais dados vêm do gamelist da base; se não houver, do gamelist atual do cartão; se também não houver, do nome limpo do arquivo. Mídia só entra se o arquivo existir no cartão.
- **Quando usar:** quando o gamelist do cartão sumiu, ficou incompleto ou está bagunçado.
- **Risco:** baixo. O gamelist atual vira `gamelist.xml.bak` (com *Backup* ligado, o padrão) e o `gamelist.db` vira `gamelist.db.bak`.

### 📁 Copiar a pasta inteira → fila (escolha um sistema)

- **O que faz:** põe na fila a pasta do sistema inteira, como está na base, incluindo o `gamelist.xml` original (copiado por último). Passa pela mesma fila: um arquivo por vez, verificação, checagem de espaço.
- **Quando usar:** para pastas que não são de jogos soltos, como `bios`, ou quando você quer o sistema completo no cartão.
- **Risco:** ocupa bastante espaço; a fila não começa se não couber. O `gamelist.xml` do cartão é substituído pelo da base.

### ⟳ Reler pasta da base (escolha um sistema)

- **O que faz:** lê de novo, direto do disco, a pasta desse sistema na base, ignorando o cache.
- **Quando usar:** depois de adicionar, trocar ou apagar ROMs nessa pasta e a lista não refletir a mudança (ex.: um arquivo trocado por outro com o mesmo nome).
- **Risco:** nenhum, mas a seleção desse sistema é limpa.

### ⟳ Reler a base inteira (ignorar cache)

- **O que faz:** apaga o cache e lê todos os sistemas do disco de novo.
- **Quando usar:** se a lista parecer errada em vários sistemas, ou depois de grandes mudanças na base.
- **Risco:** nenhum, mas toda a seleção é limpa e a leitura leva mais tempo que a abertura pelo cache.

### 🗑 Remover selecionado(s) do alvo

- **O que faz:** apaga do **cartão** os jogos selecionados que estão lá (ROM, arquivos ligados como `.bin`/discos e mídias) e tira as entradas do `gamelist.xml` do cartão. Pede confirmação.
- **Quando usar:** para liberar espaço ou trocar jogos.
- **Risco:** **não dá para desfazer** no cartão. A base nunca é alterada, então dá para copiar de novo.

### Copiei os jogos, mas o gamelist.xml não foi gerado

Acontece se a cópia foi interrompida antes de gravar o gamelist, se ele foi apagado ou se os jogos foram copiados por fora (pelo Explorador, por exemplo). Não precisa copiar nada de novo:

1. Escolha o sistema na barra lateral (ex.: *PlayStation (psx)*).
2. Use **Mais ações → ♻ Recriar gamelist.xml do alvo**.

Copiar de novo também resolve: com *Pular arquivos que já existem* ligado (padrão), o que já está no cartão é pulado e o `gamelist.xml` é gravado no fim.

## Ritmo e segurança (opções da fila)

Ficam na aba *2. Fila & gamelist.xml*, no painel **Ritmo e segurança**. Mudanças durante a cópia valem a partir do próximo arquivo. Os valores "para cartão frágil" servem para cartões baratos, leitores USB simples ou cartões que já deram problema.

### Ritmo de escrita

| Opção | O que faz | Padrão | Para cartão frágil | Risco |
| --- | --- | --- | --- | --- |
| **Pausa entre arquivos** | Espera entre um arquivo e outro do mesmo jogo (ROM, `.bin`, capa, vídeo). | 250 ms | 500 ms a 1 s | Nenhum; só deixa a cópia mais lenta. |
| **Pausa entre jogos** | Espera depois de terminar um jogo, antes do próximo. É quando o cartão "respira" e o espaço livre é relido. | 500 ms | 1 a 2 s | Nenhum; só deixa a cópia mais lenta. |
| **Limite de velocidade** | Teto de MB/s na gravação. Evita rajadas longas que esquentam o cartão e o leitor. | sem limite | 5 a 10 MB/s | Nenhum; cópias grandes demoram mais. |
| **Bloco de escrita** | Tamanho de cada pedaço lido da base e gravado no cartão. Blocos menores respondem mais rápido a Pausar/Cancelar; maiores têm menos sobrecarga. | 1 MB | 1 MB | Nenhum para os dados; 256 KB deixa a cópia um pouco mais lenta. |

### Integridade

- **Verificar tamanho em bytes após cada arquivo** (padrão: ligado). Depois de gravar, confere se o arquivo no cartão tem exatamente o tamanho da origem. Se não bater, o arquivo dá erro e o jogo não entra no gamelist. O app já confere o tamanho ao renomear o temporário; esta opção faz uma segunda conferência no arquivo final. **Recomendado: sempre ligado.** Desligar só economiza alguns milissegundos por arquivo.
- **Pular arquivos que já existem com o mesmo tamanho** (padrão: ligado). Se o arquivo já está no cartão com o mesmo tamanho, ele não é gravado de novo. É o que permite retomar uma cópia interrompida e "copiar de novo" só para gerar o gamelist, sem regravar tudo. **Recomendado: ligado**, porque poupa o cartão. Risco: um arquivo do mesmo tamanho mas com conteúdo diferente (raro) não é substituído; nesse caso, apague-o do alvo e copie de novo.
- **Dry-run** (padrão: desligado; volta a desligar ao abrir o app). Roda a fila inteira **sem gravar nada** no cartão: confere o espaço, simula os jogos e mostra o `gamelist.xml` que seria gerado (aba *gamelist.xml*). Use para testar uma seleção grande antes. Risco: nenhum.
- **Modo MOVER** (padrão: desligado; **nunca volta ligado sozinho**). ⚠️ **Cuidado: apaga os arquivos da BASE.** Depois que todos os arquivos de um jogo são copiados e verificados no cartão, eles são apagados da base, e o jogo sai do `gamelist.xml` da base. Pede confirmação ao ligar e vale só para os jogos adicionados à fila depois disso.
  - **Risco alto:** a verificação é por tamanho, não por conteúdo. Um cartão com defeito ou falsificado (que mente a capacidade) pode gravar dados corrompidos com o tamanho certo, e aí a única cópia boa já foi apagada. Não dá para desfazer pelo app.
  - **Recomendado: deixar desligado.** Use só se a base tiver outro backup, e de preferência teste antes com poucos jogos.

### gamelist.xml

- **Gravar a cada N jogos** (padrão: 50). Atualiza o `gamelist.xml` do cartão a cada N jogos concluídos, além de ao pausar, cancelar e terminar. Assim, se a energia cair ou o cartão for removido, só os últimos jogos ficam fora do gamelist (e dá para recriá-lo com *Mais ações → Recriar gamelist.xml do alvo*). `0` grava só ao pausar/cancelar/terminar. Para cartão frágil: 50 está bom; valores muito baixos regravam o gamelist com mais frequência.
- **Enxuto** (padrão: ligado). Mantém só os campos que o EmulationStation usa (nome, sinopse, mídias, nota, data, desenvolvedora, gênero, jogadores...) e descarta IDs de scraper, CRC etc. O arquivo fica menor e carrega mais rápido no console. Risco: nenhum para o console; os campos descartados continuam no gamelist da base.
- **Backup gamelist.xml → gamelist.xml.bak** (padrão: ligado). Antes da primeira gravação na sessão, copia o `gamelist.xml` do cartão para `gamelist.xml.bak`. **Recomendado: ligado**; é o seu "desfazer" se algo sair errado.
- **Renomear gamelist.db do alvo para .bak** (padrão: ligado). Algumas versões do EmulationStation guardam um cache em `gamelist.db` e ignoram o XML enquanto ele existe. Renomear força o console a reconstruir a lista a partir do `gamelist.xml` novo. **Recomendado: ligado.** Risco: na primeira abertura depois disso, o console pode demorar um pouco mais para montar a lista.

## gamelist.xml e gamelist.db

- O `gamelist.xml` do destino é **mesclado**: jogos que já estavam no cartão continuam lá, e os novos entram ou são atualizados. Ele é gravado a cada N jogos (configurável), ao pausar, ao cancelar e ao terminar.
- Só entram jogos copiados (ou já existentes) com sucesso, e só as mídias que realmente foram para o destino.
- Formato UTF-8, com escape correto (`&` → `&amp;` etc.) e caminhos relativos `./jogo.chd` e `./downloaded_images/...`.
- Modo enxuto: mantém `path, name, desc, image, video, marquee, thumbnail, rating, releasedate, developer, publisher, genre, players` e campos parecidos. Descarta IDs de scraper, CRC etc.
- Backup automático: `gamelist.xml.bak` na primeira gravação da sessão.
- **Recriar gamelist do destino**: veja *Comandos (Mais ações)*.
- **gamelist.db**: algumas versões do EmulationStation guardam um cache em `gamelist.db`. O app não tenta escrever esse banco. Quando o `gamelist.xml` é regravado, o `gamelist.db` do destino é renomeado para `gamelist.db.bak` (opção ligada por padrão), para o frontend reconstruir o cache a partir do XML.
- Sem `gamelist.xml` na origem, as ROMs são listadas do mesmo jeito. O nome vem do arquivo (sem extensão e sem tags como `(USA)` e `[!]`), e a mídia é vinculada pelo nome em pastas como `images`, `downloaded_images`, `downloaded_videos`, `downloaded_wheels`, `media/...`.

## Jogos com vários arquivos

- `.cue` → `.bin`, `.m3u` → discos (inclusive em `.multidisc/`), `.gdi` → faixas, `.ccd` → `.img/.sub`, `.mds` → `.mdf`. Os arquivos ligados viajam junto e não aparecem duplicados na lista.
- **Subpastas de categoria** (ex.: `snes/# PT-BR #/`, `arcade/capcom/`, `pico-8/carts/[Action]/`) são lidas por dentro, e cada arquivo vira um jogo. O caminho é mantido no destino e no `gamelist.xml` (ex.: `./# PT-BR #/jogo.zip`). Uma pasta conta como categoria quando tem 3 ou mais arquivos e a maioria tem a mesma extensão de ROM.
- Subpastas com cara de jogo (ex.: DOS/ScummVM, com `.exe` e arquivos de dados) aparecem como **pasta-jogo** (📁) e são copiadas inteiras.
- Pastas de dados de emulador (`fbneo`, `mame2010`, `cfg`, `nvram`, `ppsspp`...) e pastas de mídia (`images`, `boxart`, `media`...) não entram como jogos.

## Observações

- O app nunca apaga a raiz de um drive nem uma pasta de primeiro nível inteira (proteção no Rust).
- Fechar a janela durante a cópia pede confirmação.
- Sobras `.pvpart` de uma queda de energia são ignoradas na leitura e sobrescritas na próxima cópia.

## Estrutura do projeto

```
src-tauri/
  tauri.conf.json         # janela, CSP, instalador NSIS
  capabilities/           # permissões do front (diálogo nativo, janela)
  src/lib.rs              # registro dos comandos
  src/drives.rs           # drives do Windows: rótulo, tipo, capacidade, livre
  src/fsops.rs            # listar/varrer, ler/gravar (atômico), apagar com proteção, cópia em blocos com pausa/cancelamento/limite
src/
  main.ts                 # monta a interface (2 abas)
  styles.css              # tema escuro
  util/format.ts          # bytes, duração, caminhos, nome limpo, sleep, mapLimit
  fs/
    access.ts             # contrato do backend de arquivos + Dir (caminho real) e helpers
    tauriBackend.ts       # backend real: chama os comandos Rust
    disk.ts               # drives e espaço livre (Rust)
    handleStore.ts        # caminhos lembrados + banco do cache (IndexedDB)
  xml/gamelist.ts         # parse/serialização do gamelist.xml, escape, caminhos
  scan/
    build.ts              # monta a lista de jogos (companheiros, mídia, categorias, pasta-jogo), função pura
    scanner.ts            # varre a pasta do sistema (com ou sem cache) e compara com o alvo
    scanCache.ts          # cache do índice da base por sistema
    base.ts               # base × alvo (pastas faltando, alvo vazio)
  queue/
    planner.ts            # jogo → arquivos a copiar
    copyQueue.ts          # fila sequencial: pausa/retomada/cancelamento, ritmo, verificação, checagem de espaço
  gamelist/writer.ts      # mescla/recria gamelist.xml no alvo, backup, gamelist.db
  ui/
    app.ts                # estado central, configurações, espaço em disco
    foldersBar.ts         # barra de pastas (seletor nativo) + estrutura de diretórios
    stepSelect.ts         # lista + inspetor + rodapé + leitura/cache
    stepQueue.ts          # fila: controles, jobs, abas Ritmo/gamelist
    logDock.ts            # log no rodapé, minimizável
    help.ts               # abre a janela de ajuda
  helpPage.ts             # página de ajuda (help.html): seções deste README
public/                   # ícone, favicon e nome (SVG)
docs/                     # logo
tests/                    # vitest + jsdom com backend de arquivos simulado em memória
```

## Versões

- **0.3.1**: favoritos na barra de sistemas (★, ficam no topo e são lembrados) e preview 25% mais largo, com capa e vídeo maiores.
- **0.3.0**: nova tela *1. Pastas e jogos* em três colunas. As pills de sistema viraram uma barra lateral com ícones por tipo de console, nome amigável, contador e filtro; a lista de jogos usa a altura toda; o preview mostra o tamanho por tipo (ROM, capa, vídeo, logo) e a entrada do gamelist.xml. A barra de base e alvo pode ser recolhida.
- **0.2.4**: ajuda ganha a aba *Ritmo e segurança*, com cada opção da fila, valores para cartão frágil e riscos (em destaque o modo MOVER).
- **0.2.3**: ajuda ganha as abas *Comandos* (todos os itens de Mais ações, com quando usar e riscos) e *gamelist.xml*; "Baixar gamelist" usa o "Salvar como" do Windows.
- **0.2.2**: ajuda em 3 abas, logo com fundo transparente, pastas `tools`/`backup`/`alg`/`boot` escondidas, abertura pelo cache sem tela de leitura.
- **0.2.1**: botão **? Ajuda** (abre estas seções numa janela), log em dock minimizável no rodapé, saves (`.srm`, `.state*`) fora da lista, abertura pelo cache bem mais rápida, "no alvo" refeito ao trocar o alvo.
- **0.2.0**: app desktop com Tauri. Seletor de pastas nativo com caminhos reais lembrados, varredura, cópia e verificação em Rust, espaço livre lido direto do Windows, sem servidor Node.
- **0.1.0**: primeira versão (web, Chrome/Edge). Seleção com busca e inspetor, fila de cópia controlada, gamelist enxuto, leitura automática do espaço do cartão, cache da base.
