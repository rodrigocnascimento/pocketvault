# Landing page do PocketVault

Site de apresentação do PocketVault, feito com **React + TanStack Router + TanStack Query** e Vite, publicado no **GitHub Pages** pelo workflow `.github/workflows/pages.yml`.

## Rodar local

```bash
cd site
npm install
npm run dev        # http://localhost:5173
```

Para simular o endereço do GitHub Pages:

```bash
PAGES_BASE=/pocketvault/ npm run build && npm run preview
```

## Como está organizado

| Arquivo | O que faz |
| --- | --- |
| `src/router.tsx` | rotas do TanStack Router (`/` e página 404), com `basepath` vindo do Vite |
| `src/routes/Home.tsx` | a landing page |
| `src/content.tsx` | textos dos recursos, segurança, passos e dúvidas (edite aqui) |
| `src/release.ts` | busca a última Release no GitHub com TanStack Query e monta o link do instalador |
| `src/components/QueueDemo.tsx` | a fila de cópia animada do topo |
| `public/` | logo, favicon e screenshots |

O botão **Baixar** aponta direto para o `.exe` (ou `.msi`) da última Release. Se a API do GitHub não responder, ele cai na página de Releases e mostra a versão de `FALLBACK_VERSION` em `src/config.ts`.

## Publicar no GitHub Pages

1. No GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions** (uma vez só).
2. Faça push para `main` com mudanças em `site/`, ou rode o workflow manualmente em **Actions → Landing page (GitHub Pages) → Run workflow**.
3. O site fica em `https://rodrigocnascimento.github.io/pocketvault/`.

O workflow passa o caminho do Pages em `PAGES_BASE`, então funciona também com domínio próprio sem mudar código.
