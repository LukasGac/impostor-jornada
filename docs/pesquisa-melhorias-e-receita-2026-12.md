# Pesquisa: melhorias e receita (dezembro de 2026)

Resultado de 5 frentes em paralelo: jogo presencial, salas online, concorrentes, monetização no Brasil, conteúdo e crescimento. Esforço: **P** pequeno, **M** médio, **G** grande.

## Resumo em uma frase

O gênero "impostor" viralizou em 2025–26 e os concorrentes cobram cerca de US$ 4,99 por semana por temas. A melhor aposta é continuar **grátis, sem anúncios, offline e forte no nicho católico em PT-BR**, ganhar dinheiro com **Pix voluntário + kit/pacotes para paróquias e eventos**, e antes de crescer resolver o **custo do polling das salas online**, que hoje limita o jogo no plano gratuito da Cloudflare.

## 1. Fazer já (alto impacto, pouco esforço)

| # | O quê | Por quê | Esforço |
|---|---|---|---|
| 1 | **Pacote Natal** grátis (presépio, ceia, amigo secreto, panetone, Missa do Galo) | Hoje é 15/12; é um gancho para compartilhar nas festas | P |
| 2 | **Open Graph** em `index.html` e `sala.html` (og:title, og:description, og:image 1200×630, og:url, canonical) | O convite da sala colado no WhatsApp aparece sem prévia, e esse é o principal canal de crescimento | P |
| 3 | **Botão "Enviar no WhatsApp"** + `navigator.share()` no convite e no resultado | Hoje só copia para a área de transferência (`sala.js`, `main.js:196`) | P |
| 4 | **Polling por fase**: 5–10 s no lobby e no resultado, "sem mudança" por revisão, chat incremental | Hoje cada jogador consulta a cada 2,5 s (`sala.js:615`). São cerca de 11,5 mil requisições por partida de 8 pessoas em 1 h, e o limite gratuito do Worker é 100 mil por dia | M |
| 5 | **Teto global de criação de salas + Turnstile** | 10 salas/min por IP (`wrangler.jsonc:18`); poucos IPs bastam para esgotar as gravações gratuitas do D1 | P |
| 6 | **Botão "Apoie" com Pix estático** (QR + copia e cola) nos Ajustes e no resultado depois de N rodadas | Sem taxa para pessoa física; sem backend; não atrapalha o jogo | P |

## 2. Bugs encontrados (modo presencial)

1. Ação `change` ("Mudar categorias ou jogadores") apaga a pontuação pendente sem confirmar (`main.js:166`); `next` bloqueia e `home` confirma. **P**
2. Nome em branco vira "Jogador N" e pode colidir com um nome digitado, gerando o erro confuso "Use nomes diferentes" (`game.js:71-72`). **P**
3. `roundView` com rodada nula muda só a variável local `page` (`views.js:39`), deixando o título, o rodapé e o wake lock errados após sincronizar com outra aba. **P**
4. "Jogar de novo" vai para a tela "Pronto" mesmo sem palavras elegíveis (`main.js:137`). **P**
5. Cada tecla num nome grava o estado inteiro no IndexedDB (`main.js:202`); falta o debounce que já existe em `scheduleDraft`. **P**
6. "Como jogar" não explica o modo "Só um sabe" (`views.js:57`). **P**

## 3. Salas online: segurança e trapaça

- **Ponto positivo:** o cliente não recebe a palavra nem os papéis dos outros antes da hora (`rooms.mjs:198-211`), a CSP é rígida e não há `innerHTML`.
- Entrar na sala não tem limite; quem foi removido volta na hora com outro apelido (`rooms.mjs:255-272`). Sugestões: limite por IP/token, lista de bloqueados e "trancar sala". **P**
- O anfitrião pode re-sortear no meio da rodada até cair no papel que quer (`rooms.mjs:345`) e cancelar votações (`rooms.mjs:378`). Sugestão: avisar no chat "rodada descartada pelo anfitrião". **P**
- A chave de IPv6 quebra com `::` (`worker/index.mjs:24`). **P**
- Timers só andam quando alguém consulta; ao voltar, várias vezes são puladas de uma só vez (`rooms.mjs:155-161`). **M**
- **Médio prazo:** um Durable Object por sala com WebSocket em hibernação tira o D1 do caminho quente e resolve os timers com `alarm()`. **G**

## 4. Jogabilidade (para a turma querer jogar de novo)

1. **Usar as avaliações** "óbvia" e "confusa" no sorteio; hoje são gravadas, mas ignoradas (`game.js:87`). **P**
2. **Cronômetro opcional** no presencial, com vibração no fim; o online já tem. **M**
3. **"Última chance" no presencial**: `sameWord` (`game.js:40`) já existe. **M**
4. **Variante "Palavra parecida"** (estilo Undercover/Mr. White): o impostor recebe outra palavra da mesma categoria. **M**
5. **Resumo do encontro** (quem mais escapou e quem mais acertou), a partir de `encounter.events`. **M**
6. **Revanche + card de resultado** para compartilhar no online; espectador ou fila para quem chega no meio. **M**
7. Instalação no Android (`beforeinstallprompt`), `shortcuts` e `screenshots` no manifest, ícone maskable separado. **P/M**

## 5. Conteúdo

- 940 palavras sem duplicatas e nenhuma dica contendo a palavra (verificado por script). Com o filtro fácil+médio sobram 48 por categoria, então grupos semanais veem repetição rápido.
- A tabela em `EDITORIAL.md:5-11` está desatualizada (diz 200/50/40; o certo é 220/60/60).
- **Pacotes sazonais grátis** (isca): Natal → Quaresma/Páscoa (fev–abr) → Festa Junina (mai–jun).
- **Pacotes de nicho** (candidatos a pagos ou bônus de apoio): Escola/ENEM (professores), Novelas e TV BR, Memes BR (revisar a cada trimestre), Futebol BR, Família/Kids, Vida de Jovem/Retiro (acampamento, crisma, louvor).

## 6. Concorrentes

| Concorrente | Monetização | Observação |
|---|---|---|
| Undercover (tem PT-BR) | IAP de US$ 0,99 a 5,99; remover anúncios custa US$ 3,99 por 4 semanas | Nota 4,8 com ~75 mil avaliações no iOS; variante "Mr. White" |
| Clones "Impostor" (Impostify, Imposter Who?...) | Assinatura semanal de US$ 4,99 ou anual de US$ 29,99; anúncio entre fases; 1–2 temas grátis | Reclamação recorrente: "tudo é pago" |
| Spy / Spyfall | "Desbloquear tudo" por US$ 7,99; vitalício até US$ 19,99 | Multiplayer pago |
| Bible Imposter Game | Grátis + IAP | Só em inglês e pequeno; **o nicho católico em PT-BR está vazio** |

Fontes: apppricinglab.com/app/apple/946882449, adapty.io/paywall-library/imposter-who/, apps.apple.com/us/app/-/id6756243014, blogs.tuni.fi/playlab (viralização do "word impostor").

## 7. Como ganhar dinheiro (da melhor para a pior opção)

> Atenção: o app promete "Todas são livres, sempre" (`views.js:29`) e "Não há conta, anúncios" (`views.js:57`, `views-extra.js:19`). Bloquear conteúdo que hoje é grátis quebra essa promessa; prefira **adicionar** conteúdo novo como bônus de apoio.

1. **Pix voluntário** no app. Taxa zero para pessoa física (Resolução BCB nº 19; atenção ao limite de 30 Pix por mês e a QR dinâmico). Receita baixa, mas o público de igreja costuma doar. **P**
2. **Venda para paróquias, escolas, catequese e retiros** (o maior potencial): pacote personalizado com o tema do retiro e os nomes da equipe, "modo evento" com marca da paróquia, kit para imprimir + roteiro de dinâmica de 15 min. Preço sugerido: R$ 30 a 150 por evento. Kiwify (~8,99% + R$ 2,49) ou Hotmart (9,9% + R$ 2,49). **M**
3. **Pacotes extras com código de licença, sem conta**: Pix via Mercado Pago (0,49% a 0,99%) ou AbacatePay (~R$ 0,80, confirmar) → webhook no Worker → código `IMP-XXXX-XXXX` assinado com HMAC e guardado no D1 → o app valida e guarda o desbloqueio. Ganchos no código: catálogos em `main.js:228` e `categories.js`; no online, `subset(chosen,categories)` em `rooms.mjs:347` e `entries` em `worker/index.mjs:30`. **M/G**
4. **Plano de anfitrião** no online: mais de 15 jogadores (`rooms.mjs:258`), salas com mais de 12 h (`rooms.mjs:8`), lista de palavras própria, senha e visual da sala. Exige resolver o custo antes (seção 3). **G**
5. **Google Play via TWA** (US$ 25, pagos uma vez) só para **visibilidade** na busca "jogo do impostor". Bens digitais dentro do app ainda exigem Play Billing; a abertura para cobrança própria só chega ao Brasil até 30/09/2027. Publique grátis, sem compras dentro do app. **M**
6. **apoia.se / Catarse** (13%): só se formar comunidade fiel.
7. **Anúncios: evitar.** O RPM no Brasil é baixo (R$ 3 a 15), o anúncio pode revelar a carta no passa-o-celular e há risco de reputação com menores e igreja.

**Parte legal:** a maioria das fontes indica que os CNAEs de software (6201–6203) **não** são permitidos ao MEI. Comece como pessoa física (carnê-leão; Hotmart e Kiwify aceitam CPF). Quando a receita crescer ou paróquias pedirem nota fiscal, abra ME no Simples com um contador.

## 8. Plano de crescimento

1. **Domínio próprio** (ex.: impostordajornada.com.br); `*.workers.dev` passa pouca confiança e é ruim para SEO.
2. **Prévia dinâmica do convite** gerada no Worker ("Entre na sala ABCD") com texto pronto para o WhatsApp.
3. **Página de entrada para SEO**: "jogo do impostor online", "jogo do impostor católico/bíblico"; `robots.txt`, `sitemap.xml` e JSON-LD.
4. **Convite que gera novos anfitriões**: no fim da partida, quem entrou por convite vê "Crie sua sala" e "Instale".
5. **Vídeos curtos** de partidas reais de grupos jovens; convidar criadores católicos.
6. **Kit para coordenadores** de PJ, Crisma, EJC e RCC (PDF + QR + roteiro), espalhado pelos grupos de WhatsApp de paróquia.

## Ordem sugerida

1. Esta semana: pacote Natal, OG + WhatsApp, bugs 1–5, Pix.
2. Janeiro: polling por fase, teto e Turnstile, limite de join; avaliações no sorteio; domínio próprio.
3. Fevereiro: pacote Quaresma, kit para paróquias na Kiwify, página de SEO, cronômetro e última chance no presencial.
4. Depois: código de licença para pacotes, Durable Objects, Google Play.

*As taxas e as regras de lojas mudam; confirme nas páginas oficiais antes de decidir.*
