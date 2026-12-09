import type { ReactNode } from 'react'

const stroke = { fill: 'none', stroke: '#22c55e', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const FEATURES: { title: string; text: ReactNode; icon: ReactNode }[] = [
  {
    title: 'Navegue pelo backup inteiro',
    text: 'Sistemas na lateral com ícones e favoritos, busca por título, filtros de mídia e do que já está no cartão. Aguenta dezenas de milhares de jogos.',
    icon: <svg viewBox="0 0 40 40" {...stroke}><rect x="4" y="7" width="32" height="26" rx="4" /><path d="M4 15h32M13 15v18" /></svg>,
  },
  {
    title: 'Veja antes de escolher',
    text: 'Capa, vídeo, logo, sinopse e metadados de cada jogo, além da lista exata de arquivos que vão para o cartão.',
    icon: <svg viewBox="0 0 40 40" {...stroke}><rect x="5" y="5" width="30" height="30" rx="4" /><path d="M5 27l9-9 7 7 5-5 9 9" /><circle cx="27" cy="13" r="3" /></svg>,
  },
  {
    title: 'Fila de cópia controlada',
    text: 'Um arquivo por vez, com pausas, limite de MB/s e verificação de tamanho. Pause, retome ou cancele quando quiser.',
    icon: <svg viewBox="0 0 40 40" {...stroke}><path d="M8 10h24M8 20h24M8 30h14M27 27l4 4 6-8" /></svg>,
  },
  {
    title: 'gamelist.xml enxuto',
    text: 'Mesclado no cartão só com os jogos e mídias que de fato foram copiados, com backup automático do arquivo anterior.',
    icon: <svg viewBox="0 0 40 40" {...stroke}><path d="M10 5h14l8 8v22H10z" /><path d="M15 21l-3 3 3 3M25 21l3 3-3 3M21 19l-2 10" /></svg>,
  },
]

export const SAFETY: { title: string; text: ReactNode }[] = [
  { title: 'Nunca lota o cartão', text: 'O espaço livre é lido do disco. A cópia não começa se a fila não couber e é conferida de novo antes de cada jogo.' },
  { title: 'Cada arquivo é verificado', text: 'O tamanho em bytes é comparado com a origem. Se não bater, o jogo não entra no gamelist.' },
  { title: 'O jogo só aparece quando está completo', text: <>ROM e faixas primeiro, mídias depois, e o <code>.cue</code> ou <code>.m3u</code> por último.</> },
  { title: 'Pausa sozinha quando algo dá errado', text: 'Disco cheio, cartão removido ou três erros seguidos param a fila na hora.' },
  { title: 'Teste sem gravar nada', text: 'O modo dry-run simula a fila inteira e mostra o gamelist que seria gerado.' },
]

export const STEPS: { title: string; text: ReactNode }[] = [
  { title: 'Escolha a base', text: <>Aponte a pasta do seu backup, por exemplo <code>C:\EASYROMS</code>, pelo seletor do Windows.</> },
  { title: 'Escolha o cartão', text: 'Selecione o cartão SD do R36S. O app detecta o drive e lê a capacidade e o espaço livre.' },
  { title: 'Selecione os jogos', text: 'Marque jogos soltos, intervalos com Shift ou sistemas inteiros, e escolha quais mídias levar.' },
  { title: 'Copie com segurança', text: 'Ajuste o ritmo, clique em Iniciar e deixe a fila trabalhar. O gamelist é gravado no final.' },
]

export const FAQ: { q: string; a: ReactNode }[] = [
  { q: 'O PocketVault vem com jogos?', a: 'Não. Ele só organiza e copia arquivos que já estão no seu computador. Use apenas jogos dos quais você tenha o direito de fazer cópia.' },
  { q: 'Funciona com outros portáteis além do R36S?', a: <>Sim, com consoles que usam EmulationStation e o formato <code>gamelist.xml</code>, como os que rodam ArkOS ou dArkOS.</> },
  { q: 'Ele apaga alguma coisa da minha base?', a: 'Só se você ligar o modo mover, que pede confirmação, apaga da base apenas depois de verificar a cópia e nunca volta ligado sozinho. Por padrão, a base é só lida.' },
  { q: 'E jogos com vários arquivos, como .cue e .bin?', a: <>São reconhecidos automaticamente: <code>.cue</code>, <code>.m3u</code>, <code>.gdi</code>, <code>.ccd</code> e <code>.mds</code> levam junto os arquivos ligados, e pastas de jogos de DOS ou ScummVM são copiadas inteiras.</> },
  { q: 'Meus dados vão para a internet?', a: 'Não. O app roda no seu PC e lê e grava só nas pastas que você escolher.' },
]
