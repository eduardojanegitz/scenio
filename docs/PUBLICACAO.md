# Publicação

**Situação:** no ar desde 22/12/2026. Um envio para a `main` atualiza o site; as salas são publicadas à parte.

| Parte | Onde | Como |
|---|---|---|
| Salas | Cloudflare Workers, plano gratuito | `npx wrangler login` e `npx wrangler deploy` |
| Site | Vercel, plano gratuito | Projeto ligado ao repositório `scenio` no GitHub |

## Ordem

1. Publicar as salas. A Cloudflare devolve um endereço `https://scenio-salas.<conta>.workers.dev`.
2. Na Vercel, criar o projeto `scenio` com a variável `VITE_ROOMS_URL` igual a esse endereço. Sem ela, a publicação falha de propósito.
3. Se o endereço do site mudar (hoje: `https://scenio-eight.vercel.app`), corrigir `ALLOWED_ORIGINS` em `wrangler.jsonc` e publicar as salas de novo.
4. Se o endereço das salas mudar (hoje: `https://scenio-salas.scenio.workers.dev`), corrigir `vercel.json` e `VITE_ROOMS_URL`.
5. Testar o site publicado: `$env:SITE="https://scenio-eight.vercel.app"; npx playwright test -c playwright.producao.config.ts`

## Proteções

- As salas só respondem ao site autorizado. Isso vale para navegadores; um programa pode falsificar a origem.
- Limites aproximados, por endereço de internet: 20 salas novas e 120 acessos por minuto.
- A confirmar na publicação: se o limitador funciona no plano gratuito (a documentação consultada não diz).

## Ensaio local

`npx playwright test -c playwright.producao.config.ts` compila o site, aplica as regras do `vercel.json` e testa com as salas em outro endereço.
