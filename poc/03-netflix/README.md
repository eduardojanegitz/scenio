# PoC 3: Netflix (extensão, rede local)

Código descartável. Pergunta: uma extensão mantém a Netflix sincronizada entre dois computadores, com tocar, pausar e avançar?
Opção B, aprovada pelo usuário em 22/12/2026.

> **Ainda não testada na Netflix de verdade.** Os testes automáticos usam uma página local que imita o player.
> Os termos da Netflix proíbem inserir código no serviço e permitem restringir ou encerrar contas. O risco é das contas usadas no teste.

## Rodar

```powershell
npm install
npm start
```

Nos dois computadores: Chrome > `chrome://extensions` > **Modo do desenvolvedor** > **Carregar sem compactação** > pasta `dist`.
No segundo computador, copie a pasta `dist`. Só um dos dois precisa rodar o servidor.

Para remover: `chrome://extensions` > **Remover**.

## Testar com um computador só

Duas janelas do mesmo Chrome, lado a lado e visíveis, no mesmo título. O plano da Netflix precisa permitir duas telas ao mesmo tempo.
Depois de atualizar a extensão: recarregar em `chrome://extensions` e recarregar as páginas da Netflix.

## O que a extensão faz e não faz

- Só atua em `www.netflix.com` e só conversa com um servidor da rede local.
- Lê: posição, duração, se está tocando, número do título na URL e código de erro, se houver.
- Não lê e-mail, senha, perfil, cookies nem catálogo. Não toca no DRM, não grava nem transmite vídeo.
- `bridge.js` é o único trecho junto do código da Netflix: chama a função interna de avançar e lê a posição. Essa função não é documentada e pode mudar a qualquer momento; sem ela, sobram tocar e pausar.

## Situação

| Verificação | Situação |
|---|---|
| Tocar, pausar, avançar e voltar, na imitação | Aprovado: um comando por ação, sem laço |
| Roteiro (comandos, queda, entrada tardia, conflitos), na imitação | Aprovado |
| Título diferente em cada computador | Aprovado: avisa e oferece abrir o da sala |
| Função interna ausente | Aprovado: avisa e mantém tocar e pausar |
| Duas janelas do mesmo Chrome, na imitação | Aprovado |
| Player lento ao avançar (até 0,7 s + 0,5 s), na imitação | Aprovado, com a limitação abaixo |
| Netflix real, duas janelas no mesmo computador | **Pendente** |
| Netflix real, dois computadores e duas contas | **Pendente, sem equipamento** (o usuário só tem um computador) |
| Anúncios (plano com anúncios) | **Pendente** |
| Troca automática de episódio, tela cheia | **Pendente** |

## Limitações

- Duas janelas no mesmo computador não provam rede, relógios diferentes nem contas diferentes.
- No player mais lento da imitação, 2 de 15 rodadas passaram de 500 ms logo após o play; no caso medido, os lados se reencontraram sozinhos em 8,6 s.
- O painel pode sumir em tela cheia.
- Os dois computadores precisam estar na mesma rede; o servidor não tem senha.

## Testes

`node test/browser.mjs controles`, `sala`, `semapi` ou `roteiro`. Acrescente `--janelas` para usar um Chrome só, ou `"?antes=700&depois=500"` para imitar um player lento. Com o servidor ligado, `results/diagnostico.log` registra o que o player faz.
