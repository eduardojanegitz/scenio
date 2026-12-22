# PoC 1: motor de sincronia (rede local)

Código descartável. Responde a uma pergunta: conseguimos manter dois dispositivos reais juntos
e recuperá-los quando algo falha?

## Rodar

```powershell
npm install
npm run video   # só na primeira vez; gera o MP4 com o Chrome instalado (cerca de 1 min)
npm start
```

Abra no computador `http://localhost:4310` e no celular, no mesmo Wi-Fi, o endereço que o terminal mostrar.
Toque em **Estou pronto** nos dois e inicie o teste. Mantenha as duas telas ligadas e as páginas visíveis.
O resultado aparece na tela e em `results/`.

## Como funciona

- A sala guarda a **intenção** (tocando, posição, instante de início) com número de versão. Cada player reporta seu estado real.
- O servidor ordena os comandos pela chegada; em conflito, vale o último. Comando repetido é descartado pelo id.
- Cada dispositivo estima o relógio do servidor pela resposta mais rápida entre as recentes.
- Diferença a partir de 40 ms: ajusta a velocidade (5%, 12% ou 25%). Acima de 400 ms, reposiciona; em aparelho lento, só acima de 1,5 s.
- Cada aparelho mede quanto demora a sair do lugar depois do play e dá o play antes, quando há tempo.
- Sem conexão, os comandos ficam bloqueados e o vídeo segue sozinho até reconectar.
- Pausa feita por fone ou tecla de mídia vira um comando; mudanças feitas pelo motor não voltam à sala.

## Situação (21/12/2026)

| Verificação | Situação |
|---|---|
| Rede local simulada | Todos os critérios atendidos |
| Dois Chromes no mesmo computador, vídeo real | Todos os critérios atendidos |
| Internet comum simulada (80 a 120 ms de ida e volta) | Latência p95 de cerca de 330 ms: **acima da meta de 300 ms** |
| Rede ruim simulada (10% de perda) | Converge; latência p95 de 750 a 1.300 ms, **acima da meta** |
| Computador + iPhone (Chrome, iOS 27) | **Funciona, com pequeno atraso percebido.** Só um play de 17 s; o teste completo não foi feito |
| 10 min contínuos | **Pendente** (feito no teste completo) |
| Internet real, Wi-Fi + 4G (opção B) | **Pendente**, depende de aprovação |

## O que o iPhone mostrou (3º teste, 21/12/2026)

- Demorou cerca de 400 ms para andar depois do play (uma medição).
- Cerca de 4 s após o play ainda estava uns 500 ms atrás; aos 15 s, estava a poucas dezenas de ms do computador; pausou no mesmo ponto (17,48 s e 17,47 s).
- Valores estimados pela hora em que o registro chegou ao servidor. O iPhone usou a página antiga em cache com o motor novo, então o ensaio inicial e a medida por segundo não rodaram. O servidor agora proíbe cache.

**Decisão do usuário:** aceitar o pequeno atraso por ora e melhorar durante o desenvolvimento.

A retomar no produto: fazer o ensaio no Ready Check; decidir se os dois começam juntos (com espera curta) ou se o lento alcança depois; repetir o teste completo de 13 min.

Na PoC 2 descobriu-se que o iPhone congela cerca de 0,5 s a cada troca de velocidade. O motor agora evita trocas nesses aparelhos (ver `../02-youtube/README.md`); isso pode explicar parte do atraso visto aqui.

## Limitações

- Se um dispositivo trava carregando, o outro segue e o atrasado alcança. Esperar ou não é decisão de produto pendente.
- Atraso muito diferente entre ida e volta da rede engana a estimativa de relógio e não aparece na medição do motor; por isso a filmagem das telas.
- A "queda de rede" do roteiro fecha a conexão; não desliga o Wi-Fi do aparelho.
- "Entrada em andamento" reinicia a sessão sem recarregar a página: não inclui o tempo de abrir o site.
- O servidor não tem senha nem HTTPS. Use só em rede de confiança e encerre ao terminar.

## Testes automáticos

`npm test` (simulações) e `npm run test:browser -- commands` / `-- playback` (Chrome real).
`node test/phone.mjs <caso>` força comportamentos de celular (ver o cabeçalho do arquivo).
Com `npm start`, cada aparelho registra o que o vídeo faz em `results/diagnostico.log`.
