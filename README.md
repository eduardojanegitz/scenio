# scen.io

Duas pessoas assistem ao mesmo vídeo do YouTube em sincronia, cada uma no seu aparelho.

**Situação:** entrega 1 do [Product Blueprint](docs/PRODUCT_BLUEPRINT.md) construída e testada em rede local. Publicada na entrega 2. A identidade [Estúdio](docs/IDENTIDADE.md) está publicada e foi testada pelo usuário no iPhone.

## Rodar

```powershell
npm install
npm run dev
```

Abra `http://localhost:5173`. O convite já sai com o endereço da rede, para abrir no celular pelo mesmo Wi-Fi.
Nenhuma conta é necessária. Os aparelhos registram medidas em `logs/`, só em desenvolvimento.

## Organização

| Pasta | O que tem |
|---|---|
| `shared/` | Regras da sala, da sincronia e contrato das mensagens. Sem rede nem tela |
| `worker/` | Servidor de salas (Cloudflare Workers + Durable Objects) |
| `src/engine/` | Conexão, motor de sincronia e adaptador do YouTube |
| `src/cena/` | Estúdio em 3D que fica atrás das telas |
| `src/screens/` | Telas |
| `tests/` | Regras (`npm test`) e fluxo em dois navegadores com YouTube real (`npm run test:e2e`) |
| `poc/` | Provas de conceito. Não fazem parte do produto |

## O que foi testado

| Verificação | Situação |
|---|---|
| Fluxo completo, sincronia, esperas, quedas, troca de vídeo, em dois navegadores no mesmo computador | Aprovado, 15 de 15 rodadas |
| Trava e saída da página | Aprovado, mas **provocadas pelo teste**, não por um anúncio real |
| Computador + iPhone reais, mesmo Wi-Fi, 2,5 min (22/12/2026): começar, pausar, retomar e avançar | Aprovado pelo usuário. iPhone: diferença p50 172 ms, p95 343 ms, máx 562 ms; computador: p95 30 ms |
| Sair da página no iPhone real | **Pendente** (não ocorreu no teste) |
| Anúncio em um só aparelho, sessão longa, internet | **Pendente** |

## Regras que valem a pena saber

- Travada de até 3 s, queda de até 5 s: a sala não para. Acima disso, espera e volta sozinha.
- No celular, sair da página para o vídeo, então a sala espera. No computador o vídeo continua em outra aba, então a sala também continua.
- Quem assiste sozinho não é pausado pela própria travada.
- Publicação: veja [docs/PUBLICACAO.md](docs/PUBLICACAO.md).

## Tela cheia

O botão **Tela cheia** amplia o vídeo com os controles da sala. Enquanto o vídeo toca, ele ocupa a tela toda, menos uma faixa de 10 px embaixo; encostar nela traz os controles, que somem 3 s depois. Pausa e espera também os trazem. Eles abrem espaço embaixo do vídeo e nunca o cobrem. O iPhone não oferece esse recurso para páginas: lá vale o botão de tela cheia do próprio YouTube, ainda não testado em aparelho real.
