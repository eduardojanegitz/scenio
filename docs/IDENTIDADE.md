# Identidade visual do scen.io

Protótipo: https://claude.ai/artifact/7WSyoJRKYkmpMpFRMPbHPr (particular).

**Situação em 22/12/2026: direção L, Estúdio, ESCOLHIDA pelo usuário** e aplicada nas telas do produto. O usuário APROVOU o visual, inclusive a tela da sala redesenhada. Publicada no mesmo dia; o usuário testou no iPhone e confirmou que funcionou. Substitui a Sala viva: ele gostou do efeito 3D dela, mas não do conjunto. O logo é provisório enquanto o nome não for decidido.

# Como o Estúdio foi aplicado

- **Código:** `src/cena/`. `cena.ts` recebe o pedido das telas, `palco.ts` decide quando desenhar e com que qualidade, `estudio.ts` monta o cenário, `poltrona.ts` esculpe as poltronas, `camera.ts` cuida do movimento e `filme.ts` desenha o filme. Cores e textos em `src/styles.css`.
- **Percurso:** início com a tela e as duas poltronas; na entrada, a poltrona vazia é de vidro e ganha corpo e cor quando a pessoa digita o nome; ao entrar, o estúdio escurece e a câmera voa para dentro da tela, enquanto o YouTube carrega.
- **Cores:** fora da sala, claro: fundo `#f3f4f6`, texto `#1a1b1f`. Dentro da sala, preto, desde a entrada e também nas pausas. Pessoas: laranja `#e8552d` e azul `#1f4fa3`, na ordem de chegada.
- **Na sala, a poltrona mostra a situação:** transparente (lugar guardado), de lado (entrou), voltada para a tela (pronta) ou de costas e apagada (carregando, em anúncio, fora da página ou com erro). O nome e a situação ficam em texto embaixo de cada poltrona.
- **Tela da sala:** o vídeo fica no centro e cresce até onde a altura deixa. A luz da tela cai no chão, e cada poltrona tem embaixo a luz da cor da pessoa; o lugar vazio é de vidro. Controles com ícones, com nome para leitores de tela. O convite abre sozinho enquanto falta alguém e a sessão não começou, e fecha quando a pessoa chega; depois, volta pelo botão Convidar. Trocar vídeo abre um painel ao lado (embaixo, no celular), nunca por cima do player.
- **Player:** cantos retos e nada por cima, por regra do YouTube. No protótipo os cantos eram redondos.
- **Bateria:** a cena congela quando o vídeo se prepara ou toca, e só redesenha por instantes se algo muda. Sem ninguém mexer, descansa depois de 1 minuto.
- **Aparelhos fracos:** primeiro perde as sombras projetadas e definição; se ainda estiver lenta, para. Sem aceleração gráfica, vale a imagem `public/cena.webp`. Com movimento reduzido, tudo parado.
- **Peso:** o 3D (three.js, licença MIT) são cerca de 137 KB compactados, baixados à parte depois que a página aparece.
- **Letra:** a do próprio sistema em aparelhos da Apple; nos outros, Inter (licença SIL OFL), servida pelo próprio site.
- **Não verificado:** bateria, computador simples, conflito de marca.

# Rodada 6, limpa e minimalista

Depois de ver a Sala viva no produto, o usuário não tem certeza se gosta do conjunto. **Gostou do efeito 3D** e quer algo mais parecido com o design da Apple. A referência é o espírito (espaço, precisão, objeto único, vidro), sem copiar marca, ícones ou letra da Apple: em aparelhos da Apple usamos a letra do próprio sistema; nos outros, Inter.

## L. Estúdio (ESCOLHIDA)

- **Conceito:** fundo claro, uma tela fina que flutua e duas poltronas esculpidas. A poltrona vazia é de vidro; quando a pessoa chega, ganha corpo e cor.
- **Na sala:** o estúdio escurece, a câmera entra na tela, e cada pessoa é a sua poltrona. Quem trava gira de costas e perde a cor.
- **Cores:** cinza claro, grafite, laranja `#e8552d` e azul `#1f4fa3`.
- **Vantagens:** cada pessoa tem um objeto reconhecível; mantém a ideia do lugar guardado; muito legível.
- **Desvantagens:** a passagem do claro para o escuro precisa ser suave à noite; não mostra gente.

## M. Vidro

- **Conceito:** cada pessoa é uma lâmina de vidro com o mesmo filme; juntas, viram uma tela só.
- **Na sala:** cada pessoa é uma peça de vidro com a inicial.
- **Vantagens:** explica a sincronia numa imagem; escura desde o início.
- **Desvantagens:** mais fria; o slogan do lugar combina menos; o vidro é o efeito mais pesado.

# Rodada 5, em 3D

Protótipo: https://claude.ai/artifact/SEGY18yszEqmXL73nSXtzy (particular).

Mantêm a ideia escolhida (duas pessoas vendo algo juntas) e o slogan. Protótipo clicável, com vídeo, convite e chegada simulados.

## J. Sala viva (escolhida, aplicada e depois substituída)

- **Conceito:** um cinema em 3D iluminado de verdade pelo filme. A câmera viaja: atrás das duas pessoas, ao lado da poltrona vazia sob um foco de luz, e para dentro da tela quando a sessão começa.
- **Letra:** Zalando Sans Expanded e Figtree. **Cores:** veludo vermelho e creme; o resto vem do filme.
- **Vantagens:** diz cinema na hora; continua a Primeira fila; a tela da cena vira o lugar do player.
- **Desvantagens:** é a mais pesada; as pessoas precisam de mais variedade.

## K. Poeira de luz

- **Conceito:** a poeira do feixe do projetor forma o nome, as pessoas e a contagem. Quem trava se desfaz e volta.
- **Letra:** Bodoni Moda e Figtree. **Cores:** petróleo, pêssego e azul claro.
- **Vantagens:** a mais incomum e poética; reage ao cursor.
- **Desvantagens:** menos cinema à primeira vista; as pessoas ficam menos reconhecíveis em tela pequena.

# Origem

Pedido do usuário: algo que lembre um cinema, uma marca extremamente marcante e a opção de assistir em tela cheia.

Pranchas: https://claude.ai/artifact/CZ4z9VXAg4xBfHWDQvyLoL (particular; só o dono abre). O vídeo das telas é um desenho de exemplo. Chat e reações aparecem nas telas, mas são da entrega 4. Nada cobre o player, por regra do YouTube.

# Rodada 4, ideias novas

Partem do que se sente numa sessão, e não de objetos de cinema. Com movimento reduzido, tudo fica parado.

## G. 3D

- **Conceito:** a imagem dupla dos óculos 3D. Verde é uma pessoa, magenta é a outra; juntas, a luz soma branco e o nome fica nítido.
- **Na sala:** cada pessoa é uma lente; o texto sai de foco quando alguém falta ou trava; as reações saltam para a frente.
- **Referências:** cinema 3D com óculos de papel; soma de luzes.
- **Cores:** sala `#120a24`, verde `#1cf25e`, magenta `#e30da1` (balões em `#cf0b92`), branco. **Letra:** Unbounded e Instrument Sans.
- **Slogan:** Só fica nítido a dois. / Takes two to focus.
- **Vantagens:** a cor explica a sincronia; ícone simples; escura desde a entrada.
- **Desvantagens:** imagem dupla lembra o TikTok, mesmo com outras cores; cansa em texto pequeno; a cor não pode ser o único sinal, por causa do daltonismo.

## H. Plano aberto

- **Conceito:** a grande cena de horizonte. O ponto do nome é o sol e as letras se alargam como tela de cinema.
- **Na sala:** o sol atravessa o céu enquanto o filme passa; duas figuras caminham até se encontrar; anoitece quando o vídeo começa.
- **Referências:** faroestes, filmes de estrada e tela larga.
- **Cores:** poente `#ff7a4d`, terra `#2a0a2e`, sol `#fff3c4`, noite `#0b1238`. **Letra:** Anybody.
- **Slogan:** Longe é só o cenário. / Distance is just scenery.
- **Vantagens:** fala da distância com emoção; dá uma função bonita ao ponto; muda muito entre dia e noite.
- **Desvantagens:** pode lembrar aplicativo de viagem; a cena perde detalhes em tamanho pequeno; animar a largura das letras gasta mais e precisa ser medido.

## I. Primeira fila (aprovada e depois recusada no acabamento)

- **Conceito:** duas pessoas vistas de costas, na luz da tela.
- **Na sala:** elas riem, pulam de susto e se encostam conforme as reações. A poltrona vazia mostra quem falta.
- **Referências:** silhuetas de plateia contra a tela.
- **Cores:** luz acesa `#c9b6ff`, sala `#1c1238`, projeção `#ff7f6b`, `#5fd0ff`, `#ffe14a` e `#8df0b4`. **Letra:** Bagel Fat One e Figtree.
- **Slogan:** Guarda meu lugar. / Save my seat.
- **Vantagens:** mostra a experiência, não um objeto; os personagens dão vida às reações e dispensam outro mascote; escolher o próprio cabelo pode virar função futura.
- **Desvantagens:** silhueta de plateia é uma imagem conhecida; precisa de variedade para as pessoas se reconhecerem; é a menos séria.

# Rodada 3, variações do Ingresso, recusada

Comum às três: cada pessoa é uma metade do ingresso; a sala escurece quando o vídeo toca, o que resolve o ponto fraco do laranja claro.

**Animações:** o convite sai impresso da bilheteria, é rasgado e se encaixa quando a outra pessoa chega, com confete de picote; a metade treme quando alguém trava; reações sobem; mensagens viram como canhoto; furos marcam a espera; a tela cheia cresce; a luz apaga. As lâmpadas da F2 param de piscar durante o vídeo; a fita da F3 anda durante o vídeo e precisa ser medida em bateria. Com movimento reduzido, tudo fica parado.

## F1. Bilheteria

- **Conceito:** a mais fiel ao Ingresso escolhido. O ponto do nome é um furo do picote.
- **Referências:** ingressos picotados e impressos de bilheteria.
- **Cores:** laranja `#ff6a13`, tinta `#1d0b05`, papel `#fff8ec`, rosa `#ffb8cf`. **Letra:** Alfa Slab One e Zilla Slab.
- **Slogan:** Metade sua, metade minha. / Half yours, half mine.
- **Vantagens:** simples, direta e forte em uma cor só.
- **Desvantagens:** é a que menos diz cinema; ainda pode lembrar site de venda de ingressos.

## F2. Meia-noite (era a recomendada)

- **Conceito:** o ingresso encontra o letreiro. O ponto do nome é uma lâmpada acesa.
- **Referências:** sessão da meia-noite, poltronas vermelhas, marquises com lâmpadas.
- **Cores:** sala `#2a0610`, vermelho `#dc1526`, papel `#fff0d8`, lâmpada `#ffd35a`. **Letra:** Bowlby One e Barlow.
- **Slogan:** A outra metade está com você. / You hold the other half.
- **Vantagens:** a que mais diz cinema; escura desde a entrada, boa para assistir à noite.
- **Desvantagens:** tem mais detalhes, que somem em tamanho pequeno; vermelho com lâmpadas é um caminho conhecido.

## F3. Rolo

- **Conceito:** o picote vira perfuração de película e cada letra é um ingresso do rolo.
- **Referências:** rolo de ingressos e película.
- **Cores:** amarelo `#ffc81f`, película `#17120a`, vermelho `#e01f2d`, papel `#fffaf0`. **Letra:** Anton e Archivo.
- **Slogan:** Um rolo só. Duas poltronas. / One reel. Two seats.
- **Vantagens:** a mais barulhenta e divertida; a fita rende muito movimento e material de divulgação.
- **Desvantagens:** a mais agitada; o logo comprido exige outra versão para espaços pequenos; a ideia das metades fica menos clara no logo.

# Rodada 2, cinema

## D. Fachada (era a recomendada)

- **Conceito:** o letreiro iluminado do cinema de rua. O ponto do nome é uma lâmpada acesa.
- **Na sala:** o aviso da sala aparece como letra de painel, embaixo do vídeo. As lâmpadas correm enquanto a sala espera e ficam acesas quando os vídeos se juntam.
- **Referências:** letreiros verticais, marquises com lâmpadas e painéis de letras trocáveis.
- **Cores:** vermelho `#e3122a`, lâmpada `#ffd35a`, painel `#fff4d6`, noite `#0c1033`, preto `#17100c`. **Letra:** Bowlby One, Barlow Condensed e Barlow.
- **Slogan:** Hoje, em cartaz: vocês dois. / Now showing: you two. No celular: Longe, na mesma sessão. / Far apart, same show.
- **Vantagens:** diz cinema na hora; tem presença em qualquer tamanho; o painel serve para qualquer aviso; boa no escuro.
- **Desvantagens:** letreiro com lâmpadas é um símbolo conhecido, então a originalidade depende do desenho; exige cuidado para as lâmpadas não distraírem; em tamanho muito pequeno, vira só o "s" com a lâmpada.

## E. Cortina

- **Conceito:** a cortina de veludo, aberta por duas pessoas, cada uma de um lado.
- **Na sala:** a cortina fica ao lado do vídeo, abre quando os dois estão juntos e se aproxima quando alguém trava. No celular ela só aparece na entrada.
- **Referências:** palácios de cinema, bocas de cena e bambolinas.
- **Cores:** veludo `#b20d1f`, dobra `#4d020b`, palco `#120003`, luz `#ffe3cf`, cordão `#ffb35c`. **Letra:** Rozha One e Albert Sans.
- **Slogan:** Cada um abre de um lado. / You open one side. I open the other.
- **Vantagens:** a mais elegante; o gesto de abrir é forte; ótima no escuro.
- **Desvantagens:** lembra tanto teatro quanto cinema; é a imagem mais usada do tema; perde o efeito na sala do celular.

## F. Ingresso

- **Conceito:** um ingresso rasgado ao meio. O ponto do nome é um furo do picote.
- **Na sala:** cada pessoa é uma metade; elas se encaixam quando os vídeos se juntam. O convite é a outra metade.
- **Referências:** ingressos picotados e impressos de bilheteria.
- **Cores:** laranja `#ff6a13`, tinta `#1d0b05`, papel `#fff8ec`, rosa `#ffb8cf`. **Letra:** Alfa Slab One e Zilla Slab.
- **Slogan:** Metade sua, metade minha. / Half yours, half mine.
- **Vantagens:** explica sozinho que é para dois; o convite vira algo para mandar; logo forte em uma cor só.
- **Desvantagens:** o laranja é claro demais para sala escura e pediria um tema escuro; ingresso também lembra site de venda; sem o picote, o ponto do nome some.

# Rodada 1, recusada

## A. Encontro

- **Conceito:** o ponto do nome são duas pessoas. Cada uma tem uma cor; juntas, criam uma terceira.
- **Narrativa:** a distância entre os dois discos mostra se vocês estão juntos.
- **Referências:** sobreposição de tintas na impressão e na serigrafia; formas recortadas.
- **Cores:** azul `#85b0ff`, rosa `#ff85c0`, encontro `#855cc0`, uva `#2a0f4a`, fundo `#f5f1ff`. **Letra:** Gabarito.
- **Movimento:** discos se atraem com leve quique e se afastam quando alguém trava.
- **Vantagens:** a marca também informa a sincronia; funciona sem texto, como ícone e na TV; acolhe casais e amigos.
- **Desvantagens:** dois círculos sobrepostos são uma forma comum (a da Mastercard é a mais conhecida; por isso evitamos vermelho, amarelo e laranja); é a menos ligada ao cinema; azul e rosa podem ser lidos como menino e menina, então a cor segue a ordem de chegada.

## B. A Deixa

- **Conceito:** o ponto é a marca no canto da película que avisava o projecionista da hora de trocar o rolo.
- **Narrativa:** apagar a luz juntos. A página escurece quando o vídeo toca.
- **Referências:** marcas de troca de rolo, créditos finais, letra de cartaz.
- **Cores:** garrafa `#0b3b33`, sala escura `#062620`, projeção `#eaf5e4`, deixa `#ffb31a`, penumbra `#9fcab5`. **Letra:** Sofia Sans e Sofia Sans Extra Condensed.
- **Movimento:** a deixa pisca duas vezes; a luz baixa e volta devagar.
- **Vantagens:** a mais cinematográfica; a melhor para assistir no escuro; história própria.
- **Desvantagens:** o ponto no alto pode ser lido como "scen'io"; poucos conhecem a marca do rolo; é mais séria e distingue menos as duas pessoas.

## C. Legenda

- **Conceito:** duas pessoas falando na mesma legenda, cada uma com seu travessão.
- **Narrativa:** a conversa vira legenda do filme e a interface fala do mesmo jeito.
- **Referências:** legendas de filme, legendas coloridas de TV, tela azul do videocassete.
- **Cores:** azul de fita `#1a2bd8`, preto, amarelo `#ffe545`, branco, azul claro `#d3d8ff`. **Letra:** Atkinson Hyperlegible Next.
- **Movimento:** corte seco, sem deslizar. Reações são descrições de som: [risos], [suspiro].
- **Vantagens:** voz mais marcante; letra feita para baixa visão; animações leves.
- **Desvantagens:** depende do texto, então perde força em símbolo pequeno e pede adaptação a cada idioma; azul e amarelo fortes cansam mais; a conversa pode se confundir com a legenda do próprio vídeo.

# Decisões da versão anterior, substituídas

- **Direção:** I, Primeira fila. ESCOLHIDA.
- **Tema:** claro antes da sessão, escuro quando o vídeo toca.
- **Mascote:** nenhum à parte; as duas pessoas da Primeira fila já são os personagens.
- **Animação:** CSS, respeitando movimento reduzido.

# Verificado

Rodada 4: contraste acima de 4,5:1 nas combinações de texto medidas (títulos desfocados do 3D não foram medidos); cliques de salas e convites testados numa imitação do editor, a 1280 e 390 px, sem corte lateral. Vídeo e convite são simulados. Bateria não medida.

Rodada 3: contraste de aproximadamente 4,5:1 ou mais nas principais combinações; cliques das salas e dos convites testados nas três variações numa imitação do editor; salas a 1280 e 390 px sem corte lateral; versão parada conferida. O convite é simulado.

Rodada 2: contraste de pelo menos 4,5:1 nas principais combinações de texto; salas a 1280 e 390 px sem corte lateral. **Não verificado:** conflito de marca registrada, uso na TV e teste com pessoas.

# Pendente antes do logo final

- Nome: `scen.io` está registrado por terceiros e existe o concorrente Scener.
