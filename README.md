# Impostor da Jornada

Jogo próprio em português para 3 a 15 amigos jogarem passando um único celular. Site estático instalável como PWA, com 720 pares de palavras e dicas, sem conta, anúncios, backend ou dependências de produção.

## Rodar e verificar

Requer Node.js 20 ou superior. Nenhuma instalação de pacotes é necessária.

```powershell
npm start
npm test
```

Prévia local: http://127.0.0.1:4173. O servidor aceita apenas conexões locais. A instalação e o service worker requerem HTTPS em produção; localhost funciona para desenvolvimento.

Os arquivos de produção ficam em `dist/`. `.openai/hosting.json` vincula este código ao projeto Sites já criado. Reutilize esse identificador para atualizar a publicação. Não crie outro Site para mudanças neste jogo.

## Instalar no iPhone

1. Abra o link publicado no Safari.
2. Use Compartilhar → Adicionar à Tela de Início.
3. Se aparecer “Abrir como App da Web”, mantenha ativado e toque em Adicionar.
4. Abra pelo novo ícone com internet e aguarde **Disponível offline**.
5. Ative o modo avião e jogue normalmente.

O jogo inclui essas instruções no botão “Instalar no iPhone”. Safari e o app instalado podem ter armazenamento separado: abra pelo ícone para preparar o cache e importe suas categorias ali, se necessário.

## Regras e dados

- Um impostor por rodada, ou dois a partir de 7 jogadores; com dois, nenhum sabe quem é o outro. Os demais recebem exatamente a mesma palavra.
- A carta de todos mostra a categoria da palavra sorteada, para o impostor saber de que assunto se trata sem que o formato da carta o denuncie.
- A dica do impostor é opcional. Sem dica, ele recebe apenas seu papel e a categoria.
- A distribuição ocorre na ordem dos jogadores; o início da conversa é sorteado independentemente do impostor. O resultado avisa para quem entregar o celular na rodada seguinte.
- A votação é verbal. A revelação exige confirmação. O placar é opcional: a turma registra quem levou a rodada (turma acerta: +1 para cada um; impostor escapa: +2 para cada impostor), uma única vez por rodada, e o placar fica no aparelho até ser zerado.
- Rodadas salvas pela versão anterior (um único `impostor`) são convertidas por `migrateRound` ao abrir o jogo.
- O histórico usa a palavra normalizada para impedir repetições, inclusive entre categorias próprias e prontas. Quando um conjunto filtrado se esgota, somente ele reinicia seu ciclo.
- Nomes, opções, categorias próprias, histórico e rodada ficam no `localStorage` deste aparelho. A visibilidade da carta existe apenas em memória. Sair da tela ou recarregar sempre oculta a carta, sem avançar o jogador.
- Não há sincronização, analytics, fontes externas nem chamadas de IA. Apagar dados do navegador pode remover configurações e categorias próprias. Backups exportam apenas essas categorias, sem nomes ou partidas.

## Conteúdo e manutenção

O catálogo está separado em `bible.json` (200), `catholic.json` (200) e `general.json` (320). Cada registro contém `id`, `categoryId`, `word`, `hint`, `difficulty` (`easy`, `medium`, `hard`) e, nas categorias religiosas, `reference` editorial. Novas entradas devem manter IDs estáveis, palavras distintas e dicas concretas (ver critérios em EDITORIAL.md). Para revisar dicas: `node scripts/hints-report.mjs [categoria]` lista tudo em TSV; `node scripts/apply-hints.mjs arquivo.tsv` aplica linhas `id<TAB>dica`, validando antes de gravar. Não use trechos protegidos de traduções bíblicas.

Referências editoriais e critérios estão em [EDITORIAL.md](EDITORIAL.md). As dicas são associações de jogo, não definições doutrinárias. O nome Jornada identifica a turma; não implica vínculo oficial com qualquer movimento ou retiro.

As regras puras de sorteio, filtros, distribuição e backup ficam em `dist/game.js`; a interface e persistência em `dist/app.js`. Para cada nova publicação que altere arquivos da PWA, incremente o nome de cache em `dist/sw.js` e mantenha a lista de pré-cache completa. O botão de atualização aparece entre partidas, preservando uma rodada em andamento.

O backup é JSON com `format: "impostor-da-jornada"`, `version: 1` e `categories: [{ name, entries: [{ word, hint, difficulty }] }]`. A importação valida tudo antes de confirmar a substituição das categorias próprias; IDs locais novos são gerados. Limites: 2 MB, 30 categorias, 500 palavras por categoria. Texto é escapado na interface.

## Verificação realizada

- 16 testes automatizados: integridade dos 720 registros, dicas distintas (únicas na categoria, no máximo 2 vezes no catálogo), sorteios para 3 e 15 jogadores, dois impostores, categoria na carta, migração do formato antigo, placar, dica desligada, filtros, histórico, transições, estado recuperável, importação/exportação e arquivos offline.
- Navegador (v3): partida de 7 com 2 impostores e placar, rodada antiga migrada e revelada corretamente, layout da carta e do resultado em 375 px.
- Navegador: partidas completas para 3 e 15, com e sem dica, recarregamento com carta ocultada, criação/edição de categoria e exportação/importação do mesmo backup.
- Offline: servidor local encerrado e inacessível por HTTP; página recarregada pelo service worker; 15 cartas distribuídas normalmente sem conexão com o servidor.
- Layout inspecionado em larguras de 320, 390 e 1280 pixels.

A instalação real e o modo avião precisam ser conferidos no iPhone do usuário; o ambiente de desenvolvimento não tem acesso a um iPhone físico. Dados offline estão sujeitos às políticas de armazenamento do iOS.
