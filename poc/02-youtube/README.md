# PoC 2: YouTube (rede local)

Código descartável. Pergunta: o motor da PoC 1 mantém dois players do YouTube juntos, respeitando as regras da plataforma?

## Rodar

```powershell
npm install
npm start
```

Computador: `http://localhost:4320`. Celular, no mesmo Wi-Fi: o endereço que o terminal mostrar.
Usa o motor em `../01-sync-engine`; não precisa de conta nem chave de API.

## O que se descobriu (21/12/2026, Chrome automatizado no computador)

| Pergunta | Resposta |
|---|---|
| Dá para ajustar a velocidade aos poucos? | Sim, em passos de 5% |
| A posição informada pela API é confiável? | Sim: até 1 ms do vídeo real. Exceção: depois de uma busca em pausa, segue informando a antiga |
| Os controles do próprio YouTube funcionam? | Sim: tocar, pausar e avançar chegam ao outro lado, um comando por ação, sem laço |
| Vídeo que não permite incorporação? | Erro 150; a sala avisa os dois e aceita outro vídeo |
| Dá para detectar anúncio? | **Em aberto.** Não vi nenhum nos testes. A API não avisa; o motor só percebe que o vídeo não anda e mostra "carregando ou em anúncio" |

## O que o iPhone mostrou

- Cada troca de velocidade congela o vídeo cerca de 0,5 s. O motor corrigia o atraso mudando a velocidade, o que criava outro atraso, em ciclo.
- Diferença para a sala naquele teste: metade das medições até 367 ms, 95% até 827 ms (meta: 500 ms).
- Agora, no iPhone, a velocidade não muda: diferença de até 350 ms é tolerada e, acima disso, há um único salto, cada vez mais espaçado. Outros aparelhos com o mesmo defeito são descobertos por medição.
- Play leva de 0,2 a 0,5 s para andar; avançar tocando, de 0,6 a 1,1 s.

- Comandos no aparelho real (antes da última correção): 20 de 20 aplicados nos dois lados; latência no iPhone p50 173 ms, p95 1.012 ms.
- O teste automático de 22/12 (`results/2026-12-22T02-51-08-772Z.json`) saiu **reprovado e sem valor da 2ª etapa em diante**: o vídeo do iPhone pausou e a página ficou escondida 10 s depois do início dela. Reprodução contínua, queda de rede, entrada tardia e conflitos seguem **sem medição no iPhone**.
- Sair da página no iPhone pausa o vídeo, e o motor repassa a pausa para a sala. Decidir no produto se é isso que se quer.

- Um segundo teste automático, já com a correção, foi interrompido porque o servidor foi encerrado por engano no meio dele (03:05 UTC). Não há resultado; falta repetir.

## Situação

| Verificação | Situação |
|---|---|
| Dois Chromes, primeiro minuto do vídeo | Todos os critérios atendidos |
| Buscas distantes (2 min ou mais) | Funcionaram no iPhone (até 269 s). No teste automatizado, o YouTube não entregou esse trecho ao navegador automatizado, nem sem o nosso motor |
| Computador + iPhone (Chrome, iOS 27) | Funciona. As travadinhas sumiram, confirmado pelo usuário e pelo registro: depois de 2 ajustes nos primeiros 6 s, 54 s seguidos sem nenhuma correção, com cerca de 125 ms entre os aparelhos |
| Anúncio em um só aparelho | **Pendente** |
| Internet real | **Pendente** |

## Limitações

- Pausar pelo YouTube chega ao outro lado cerca de 0,3 s depois: é o tempo para distinguir pausa de arrastar a barra.
- Quem fica parado num anúncio perde a posição e salta para alcançar o outro; a sala ainda não espera.
- Alguns vídeos podem recusar a página por ela estar num endereço de rede local e funcionar num domínio real. Verificar na publicação.
- Transmissões ao vivo não foram consideradas.
- O servidor não tem senha nem HTTPS: use só em rede de confiança.

## Testes

`node test/browser.mjs controles`, `erro` ou `roteiro`. Com `npm start`, cada aparelho registra o que o player faz em `results/diagnostico.log`.
