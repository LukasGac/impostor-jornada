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

- Um impostor por rodada. Os demais recebem exatamente a mesma palavra.
- A dica do impostor é opcional. Sem dica, ele recebe apenas seu papel.
- A distribuição ocorre na ordem dos jogadores; o início da conversa é sorteado independentemente do impostor.
- A votação é verbal. A revelação exige confirmação; o jogo não atribui pontos nem decide vencedores.
- O histórico usa a palavra normalizada para impedir repetições, inclusive entre categorias próprias e prontas. Quando um conjunto filtrado se esgota, somente ele reinicia seu ciclo.
- Nomes, opções, categorias próprias, histórico e rodada ficam no `localStorage` deste aparelho. A visibilidade da carta existe apenas em memória. Sair da tela ou recarregar sempre oculta a carta, sem avançar o jogador.
- Não há sincronização, analytics, fontes externas nem chamadas de IA. Apagar dados do navegador pode remover configurações e categorias próprias. Backups exportam apenas essas categorias, sem nomes ou partidas.

## Conteúdo e manutenção

O catálogo está separado em `bible.json` (200), `catholic.json` (200) e `general.json` (320). Cada registro contém `id`, `categoryId`, `word`, `hint`, `difficulty` (`easy`, `medium`, `hard`) e, nas categorias religiosas, `reference` editorial. Novas entradas devem manter IDs estáveis, palavras distintas e dicas indiretas. Não use trechos protegidos de traduções bíblicas.

Referências editoriais e critérios estão em [EDITORIAL.md](EDITORIAL.md). As dicas são associações de jogo, não definições doutrinárias. O nome Jornada identifica a turma; não implica vínculo oficial com qualquer movimento ou retiro.

As regras puras de sorteio, filtros, distribuição e backup ficam em `dist/game.js`; a interface e persistência em `dist/app.js`. Para cada nova publicação que altere arquivos da PWA, incremente o nome de cache em `dist/sw.js` e mantenha a lista de pré-cache completa. O botão de atualização aparece entre partidas, preservando uma rodada em andamento.

O backup é JSON com `format: "impostor-da-jornada"`, `version: 1` e `categories: [{ name, entries: [{ word, hint, difficulty }] }]`. A importação valida tudo antes de confirmar a substituição das categorias próprias; IDs locais novos são gerados. Limites: 2 MB, 30 categorias, 500 palavras por categoria. Texto é escapado na interface.

## Verificação realizada

- 10 testes automatizados: integridade dos 720 registros, sorteios para 3 e 15 jogadores, dica desligada, filtros, histórico, transições, estado recuperável, importação/exportação e arquivos offline.
- Navegador: partidas completas para 3 e 15, com e sem dica, recarregamento com carta ocultada, criação/edição de categoria e exportação/importação do mesmo backup.
- Offline: servidor local encerrado e inacessível por HTTP; página recarregada pelo service worker; 15 cartas distribuídas normalmente sem conexão com o servidor.
- Layout inspecionado em larguras de 320, 390 e 1280 pixels.

A instalação real e o modo avião precisam ser conferidos no iPhone do usuário; o ambiente de desenvolvimento não tem acesso a um iPhone físico. Dados offline estão sujeitos às políticas de armazenamento do iOS.
