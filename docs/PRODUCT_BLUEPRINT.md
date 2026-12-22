# scen.io: Product Blueprint da primeira versão (YouTube)

**Situação: APROVADO pelo usuário em 22/12/2026.** Os itens marcados como Proposta abaixo foram aprovados nesse dia. Entrega 1 construída e testada com computador e iPhone; detalhes no README.
Marcas: **[Aprovado]**, **[Proposta]**, **[Hipótese]**, **[Pendente]**, **[Testado]**.

## 1. O que muda em relação ao plano anterior

- **[Aprovado]** Começar pelo YouTube e melhorar o restante depois.
- A Netflix continua no produto, mas sai desta primeira versão. A extensão existe em `poc/03-netflix` e só foi testada numa imitação.
- **[Proposta]** Construir a função antes da marca, com interface neutra. As três direções criativas (Fase 01) vêm depois da entrega 2.

## 2. Para quem e para quê

**[Proposta]** Casais e amigos à distância, duas pessoas por sala.

| Pessoa | Situação | O que precisa |
|---|---|---|
| Quem convida | No computador, já sabe o vídeo | Sala pronta em menos de 1 minuto |
| Quem recebe | Abre o link pelo WhatsApp, no celular | Entrar sem conta e sem instalar nada |

## 3. Jornada

1. Cola um link do YouTube e cria a sala.
2. Envia o convite (link ou QR Code).
3. A outra pessoa abre, digita um nome e entra.
4. As duas tocam em **Estou pronto** (o toque também libera o som no iPhone).
5. O vídeo começa junto. Qualquer uma pode tocar, pausar, avançar ou trocar o vídeo.
6. Conversam e reagem ao lado do vídeo.
7. Quem cair volta sozinho para o ponto certo.

## 4. Escopo **[Proposta]**

| Entra | Fica para depois |
|---|---|
| Sala privada, convite por link e QR Code | Conta, amigos, histórico |
| Entrada como convidado, só com nome | Voz e vídeo |
| Pronto, presença e reconexão | Netflix e outros streamings |
| Tocar, pausar, avançar, trocar vídeo | Fila, sorteador, agendamento |
| Chat e reações, sem guardar mensagens | Modos Date Night e Fantasma, cápsula de memórias |
| Aviso de quem está carregando ou saiu | Smart TV |

A busca de vídeos dentro do app fica fora: a API do YouTube dá só 100 buscas por dia. Colar o link não usa essa cota.

## 5. Regras do produto

| # | Regra | Situação |
|---|---|---|
| R1 | As duas pessoas controlam igualmente; vale o último comando que chega ao servidor | Testado nas PoCs; Proposta como regra |
| R2 | A sala começa junto, com cerca de 1 s de preparação | Proposta |
| R3 | Se alguém trava, entra em anúncio ou sai da página, a sala pausa para as duas e diz quem a sala está esperando | Proposta |
| R4 | A outra pessoa pode tocar em **Continuar sem esperar**; quem ficou para trás alcança a sala depois | Proposta |
| R5 | Travadas de até 3 s não pausam a sala | Hipótese, ajustar em teste |
| R6 | A sala aceita 2 pessoas e é apagada 24 h depois que a última sai | Proposta |
| R7 | O convite é um código longo e aleatório; quem tem o link entra enquanto houver vaga | Proposta |

O YouTube não informa oficialmente quando há anúncio. O app só percebe que o vídeo parou de andar, e isso **ainda não foi testado com anúncio real**.

## 6. Telas (rascunho de estrutura, sem visual)

```
INÍCIO                     ENTRADA PELO CONVITE       SALA (computador)
+--------------------+     +--------------------+     +--------------------+--------+
| Cole um link do    |     | Ana convidou você  |     |                    | Ana  ● |
| YouTube            |     | Seu nome [_______] |     |   vídeo (livre)    | Beto ● |
| [______________]   |     | [ Entrar ]         |     |                    |  chat  |
| [ Criar sala ]     |     +--------------------+     +--------------------+        |
+--------------------+                                | tocar  avançar  :) | [____] |
                                                      +--------------------+--------+
Celular em pé: vídeo em cima, controles, chat embaixo.
```

Nada fica sobre o vídeo: o YouTube proíbe cobrir o player. Reações e avisos aparecem ao lado ou abaixo.
Estados previstos: sala vazia, esperando a outra pessoa, carregando, alguém parado, reconectando, sala cheia, sala expirada, vídeo que não permite incorporação.

## 7. Arquitetura

```
navegador (site)  <-- WebSocket -->  uma sala = um processo com o estado oficial
  motor de sincronia                   ordem dos comandos, presença, chat de passagem
  adaptador do YouTube
```

O motor e o adaptador vêm das PoCs, reescritos com tipos e testes. O adaptador separado é o que permitirá Netflix e TV depois.

| Hospedagem | Vantagens | Desvantagens |
|---|---|---|
| **A. Site na Vercel, salas na Cloudflare** (recomendada) | Mantém sua preferência e o endereço `scenio.vercel.app` | Duas contas; o plano gratuito da Vercel não permite uso comercial |
| B. Tudo na Cloudflare | Uma conta e uma publicação | Abre mão da Vercel; endereço `workers.dev`; regra de uso comercial não verificada |
| C. Vercel + Ably | Serviço de mensagens pronto | O Ably só entrega mensagens: o estado oficial da sala precisaria de outro serviço |

**[Proposta]** React, TypeScript, Vite e Tailwind no site; Zod para validar mensagens; Vitest e Playwright para testes.
Next.js, banco de dados, Prisma e login ficam de fora agora: sem contas nem histórico, não teriam função.

## 8. Custo e limites

Custo previsto: **R$ 0**. Nenhuma cobrança será ativada.

| Limite gratuito da Cloudflare | Equivale a |
|---|---|
| 13.000 GB-s por dia | Cerca de 28 horas de sala ativa por dia (umas 14 sessões de 2 h) |
| 100.000 requisições por dia | Com o ritmo da PoC (medido: 4,5 mensagens/s por aparelho), só cerca de 3 horas de sala |

Por isso a versão do produto foi reduzida para cerca de 1 mensagem a cada 5 s por aparelho (medido: 0,12 a 0,23 por segundo, umas 60 horas de sala ou mais). O limite que vale passa a ser o primeiro. Contas conservadoras: consideram cada mensagem como uma requisição.
Ao passar do limite gratuito, novas operações dão erro até 00:00 UTC (21h de Brasília); não há cobrança. O app deve explicar isso.

## 9. Segurança e privacidade

- Nenhuma credencial é pedida. Guardamos só o nome digitado e o estado da sala, apagados com ela.
- Mensagens do chat não são gravadas. Todo evento é validado e há limite de envio por pessoa.
- O player é do Google e pode usar cookies próprios; o aviso de privacidade precisa dizer isso.

## 10. Regras do YouTube que afetam o negócio

Não podemos cobrir o player, impedir anúncios nem cobrar para assistir. Uma versão paga teria que cobrar por outra coisa.

## 11. Como saberemos que está pronto

| Medida | Meta | Hoje, em rede local |
|---|---|---|
| Diferença entre os aparelhos | até 500 ms em 95% do tempo | cerca de 125 ms entre computador e iPhone |
| Comando chega ao outro lado | até 500 ms em 95% (**antes 300 ms**) | 78 ms entre computadores; iPhone 1.012 ms, acima da meta |
| Volta após queda | até 5 s | até 0,95 s, só entre computadores |
| Entrar na sala pelo link | até 20 s | não medido |

A meta de 300 ms não foi atingida nas simulações de internet (327 a 353 ms); 500 ms é uma proposta mais realista.

## 12. Entregas

| # | Entrega | Você consegue |
|---|---|---|
| 1 | Sala, convite, YouTube e sincronia, neste computador e no Wi-Fi | Usar computador + iPhone com o código do produto |
| 2 | Publicação na internet | Assistir com alguém em outra casa |
| 3 | Identidade visual: três direções para escolher | Escolher a cara do scen.io |
| 4 | Chat, reações e a interface na identidade escolhida | Ter a experiência completa |
| 5 | Testes finais: anúncio, iPhone, acessibilidade, sessão longa | Convidar pessoas de fora |

A entrega 1 não exige conta nenhuma. Para a 2, você cria as contas da Vercel, Cloudflare e GitHub (se ainda não tiver) e eu preparo o resto.

## 13. Pendências

- Nome: `scen.io` está registrado por terceiros e existe o concorrente **Scener**, de nome muito parecido. Decidir **antes de fechar o logo da entrega 3** (direções em `docs/IDENTIDADE.md`).
- Ambição comercial: não bloqueia as entregas 1 e 2; muda o plano da Vercel.
- Não testados: anúncio em um só aparelho, sessão longa e quedas no iPhone, Netflix real. Internet: publicada e confirmada pelo usuário no iPhone em 22/12/2026.

## Fontes

[Preços do Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) ·
[Regras do player do YouTube](https://developers.google.com/youtube/terms/required-minimum-functionality) ·
[Políticas do YouTube](https://developers.google.com/youtube/terms/developer-policies-guide) ·
[Cotas da API do YouTube](https://developers.google.com/youtube/data/determine_quota_cost)

## 13. Entrega 4, chat e reações

**[Aprovado em 22/12/2026]** Opção A, conversa nas poltronas (descartadas: B, coluna fixa; C, só balões). Construída e testada neste computador. Resultado aprovado pelo usuário no mesmo dia. Publicada em 22/12/2026 em https://scen-io.vercel.app e testada no ar com duas pessoas simuladas. O usuário testou no iPhone e confirmou que funcionou. Entrega concluída.

- **Balão:** aparece embaixo da poltrona de quem falou, na cor da pessoa, por 4 a 11 s conforme o tamanho. Mostra 2 linhas no celular e 3 no computador; tocar nele abre a conversa.
- **Barra:** "Reagir" e "Escrever" ocupam o lugar dos botões de reprodução enquanto abertos; o vídeo não muda de tamanho.
- **Painel "Conversa":** histórico desta sessão, com número de não lidas. Funciona também antes de o vídeo começar.
- **Reações:** ❤️ 😂 😮 😢 👏 🔥. Sobem da poltrona, que balança, e somem antes do vídeo.
- **Tela cheia:** a fala da outra pessoa abre uma faixa embaixo do vídeo e some sozinha. Na tela cheia do iPhone, que é do YouTube, o chat não aparece.
- **Entrega:** a mensagem só vale quando a sala confirma. Queda curta reenvia sem repetir; sem confirmação em 5,5 s aparece "Não enviada. Tentar de novo". Quem está sozinho não consegue escrever, porque nada é guardado para depois.
- **Limites:** 300 letras; 12 envios seguidos por pessoa e depois 2 por segundo. Links são texto, sem clique.
- **Privacidade:** nada é gravado e não há criptografia de ponta a ponta. A página de privacidade diz isso.
- **Medido em 22/12/2026, neste computador:** uma reação por segundo não mudou o desvio entre os aparelhos (até 35 ms, contra 36 ms sem reações) e o 3D volta a zero quadros depois. No celular simulado com processador 4 vezes mais lento houve uma única travada de 127 ms em 10 s.
- **Publicação:** o servidor de salas mudou e precisa ir ao ar **antes** do site. O site antigo funciona com o servidor novo; o contrário deixaria mensagens sem confirmação.

## 14. Entrega 5, testes finais **[Proposta, aguardando aprovação]**

| Opção | O que inclui |
|---|---|
| **A. Essencial** (recomendada) | Sessão longa simulada (1 h), acessibilidade, ordem igual das mensagens nos dois aparelhos, correções do que aparecer; o usuário testa anúncio real e bateria em uma sessão de verdade |
| B. Completa | A opção A mais outros navegadores e aparelhos (Firefox, Safari de computador, Android), que dependem de aparelhos emprestados |
| C. Convidar já | Chamar pessoas de fora agora e corrigir pelo retorno delas |

Pronto quando: 1 h sem perder a sincronia (até 500 ms em 95% do tempo), nenhum problema grave de acessibilidade, anúncio real sem deixar a sala presa.
