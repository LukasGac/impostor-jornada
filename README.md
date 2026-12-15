# Impostor da Jornada

Jogo em português para 3 a 15 pessoas, com 980 palavras e dicas, incluindo um especial de Natal. Escolha jogar presencialmente, passando o celular, ou entre em uma sala online pelo navegador.

Site: https://impostor-da-jornada.jornadajovemfoz.workers.dev

Quer contribuir? Veja o [CONTRIBUTING.md](CONTRIBUTING.md).

## Rodar, verificar e publicar

Use Node.js 24. Jogar, testar e gerar os arquivos não exige instalar pacotes:

~~~powershell
npm start        # prévia com SQLite em memória
npm test
npm run build    # regenera release.js, release.json e sw.js
~~~

Para rodar exatamente como na Cloudflare (Worker, arquivos estáticos e D1 local), instale as dependências uma vez com `npm ci` e use `npx wrangler d1 migrations apply DB --local` seguido de `npm run dev`.

**Publicação automática.** Todo push na `main` (inclusive um PR aceito) roda os testes, confere se `dist/` está em dia e publica na Cloudflare Workers: aplica as migrações em `drizzle/` no D1 e faz o deploy. PRs rodam só a verificação; nada é publicado a partir deles. A configuração está em `wrangler.jsonc` e `.github/workflows/ci.yml`; os cabeçalhos de segurança do site ficam em `dist/_headers`.

A prévia atende em http://127.0.0.1:4173. Para testar em aparelhos na mesma rede, defina `$env:HOST = "0.0.0.0"` no PowerShell antes de iniciar e abra o IP do computador na porta 4173. As salas da prévia ficam em memória até o servidor encerrar.

No modo online, o anfitrião cria a sala e compartilha o link ou código. Cada pessoa usa um apelido e recebe uma carta privada. Recarregar ou reabrir a sala no mesmo navegador recupera a identidade. Qualquer pessoa pode sair da sala, e o anfitrião pode remover participantes. Quem sai deixa de contar na votação, e o comando passa para o próximo da lista se o anfitrião sair. Quem perdeu o acesso pode ser removido e entrar de novo com o mesmo apelido. As pistas seguem a roda a partir de quem começa: cada um escreve na sua vez, e o anfitrião pode pular a vez de quem demorar. Uma pista de civil não pode conter a palavra secreta. Depois das pistas, o anfitrião abre a votação. Cada participante confirma um voto secreto escolhendo um suspeito, ou dois em rodadas com dois impostores. Quando todos votam, a sala mostra os totais por suspeito e revela os impostores. Se houver empate na última vaga, todos votam de novo somente entre os empatados. Os suspeitos já escolhidos mantêm suas vagas. Com a "última chance" ligada (padrão), quando a turma acha os impostores, cada um tem um chute para acertar a palavra; quem acerta rouba a vitória, que conta como fuga no placar. O anfitrião pode encerrar a chance. A sala repete o desempate até três vezes; se o empate continuar, o impostor escapa. Os papéis são revelados ao final. Apelidos e pistas não aceitam caracteres invisíveis. O anfitrião escolhe categorias, dificuldades, dica e número de impostores, e a sala lembra a escolha. Ele pode sortear outra rodada ao final ou descartar a palavra atual sem revelar. O anfitrião pode limitar o tempo de cada pista (30 s a 2 min, com 10 s a mais para a primeira pessoa ver a carta) e o da votação (30 s a 2 min). Quando a vez esgota, a pista é pulada; quando a votação esgota, quem não votou se abstém, e sem nenhum voto o impostor escapa. A conversa da sala fica aberta em todas as fases, com mensagens de até 200 caracteres e 12 figurinhas próprias do jogo (dist/figurinhas.svg; a lista aceita fica em dist/stickers.js). Durante a rodada, um civil não pode escrever a palavra secreta. A sala tem placar próprio, com a mesma regra do presencial, contando só rodadas votadas; o anfitrião pode zerá-lo. As salas expiram 12 horas após a última ação de jogo. A publicação usa um Worker com o banco D1 para compartilhar a sala entre aparelhos.

Depois de qualquer mudança em dist/ ou no template do service worker, execute npm run build e npm test e faça commit do resultado. O script gera release.js, release.json e sw.js com a versão, um hash do conteúdo e a lista completa de arquivos offline. Não edite os arquivos gerados manualmente; a verificação do PR falha se eles estiverem desatualizados.

## Instalar ou atualizar no iPhone

1. Abra o site no Safari e escolha Compartilhar → Adicionar à Tela de Início.
2. Mantenha “Abrir como App da Web” ativado, se a opção aparecer, e adicione.
3. Abra pelo ícone com internet e aguarde **Disponível offline**.
4. Jogue uma rodada de 7 pessoas; ative dois impostores se quiser conferir essa regra.
5. Ative o modo avião e confira outra rodada.

Para atualizar uma instalação existente, conclua a rodada, abra Ajustes e backup → Verificar atualização e toque em **Atualizar jogo ↻** quando aparecer. Uma edição ou rodada em outra aba impede a aplicação: conclua ou feche essa aba e tente novamente. A versão aparece nos ajustes. “Preparar offline” verifica e tenta reparar os arquivos com conexão.

[Instruções oficiais da Apple](https://support.apple.com/guide/iphone/iphea86e5236/ios). Safari e o app instalado podem ter dados separados; exporte e importe um backup para transferir dados. O sistema pode remover dados de sites sob pressão de espaço; a solicitação de armazenamento persistente não oferece garantia. [Política de armazenamento do WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/).

## Regras

- Um impostor, ou dois a partir de 7 jogadores. Os dois não conhecem a identidade um do outro.
- Cada civil recebe a mesma palavra. O impostor vê a categoria e, se habilitada, uma única dica indireta. As cartas usam as mesmas dimensões e cores externas.
- O jogador revela, memoriza e oculta antes de passar. Sair da janela, alternar de app ou recarregar oculta a carta sem avançar a distribuição.
- A conversa começa por alguém sorteado. Discussão e votação são verbais. A revelação exige confirmação.
- Com dois impostores, a turma precisa identificar ambos. Se qualquer um escapar, os dois vencem juntos.
- Placar opcional: vitória da turma dá +1 a cada civil; fuga dá +2 a cada impostor. O resultado só é registrado uma vez. É possível desfazer a última pontuação do encontro.
- Novos encontros arquivam o placar e preservam jogadores, categorias e histórico de palavras. Grupos têm participantes e preferências próprios; renomear alguém preserva seus pontos por identificador estável.
- Palavras são comparadas sem acentos ou diferenças de caixa para evitar repetições, inclusive entre categorias. Só o conjunto elegível reinicia ao se esgotar.
- Categorias têm chances iguais por padrão enquanto houver palavras inéditas; é possível usar a distribuição proporcional. O equilíbrio opcional de papéis considera as últimas dez rodadas e mantém todos elegíveis.
- Avaliações e palavras ocultadas ficam no aparelho; elas não são enviadas a ninguém. Uma palavra ocultada pode ser reativada nos ajustes.

## Dados, backups e recuperação

IndexedDB guarda grupos, encontros, eventos de pontuação, histórico, preferências, categorias e rascunhos. Escritas são transacionais e mantêm a cópia anterior. Abas usam revisões para impedir sobrescritas de dados mais novos. Falhas de gravação exibem aviso e permitem exportar os dados em memória.

A migração lê o localStorage antigo sem apagá-lo. Registros inválidos são isolados no backup completo, com recuperação parcial dos válidos e da última cópia íntegra disponível. Isso não substitui um backup fora do navegador.

Há dois backups JSON, com prévia antes de aplicar:

- **Completo**, formato impostor-da-jornada, versão 2, tipo full: mantém grupos, IDs, encontros, pontos, histórico, categorias, avaliações, rodada oculta e rascunhos. Restaurar substitui os dados do aparelho.
- **Categorias**, versão 2, tipo categories: compartilha apenas categorias próprias. Permite adicionar ou substituir; ao adicionar, nomes repetidos recebem um sufixo. Backups de categorias da versão 1 continuam aceitos.

Limites consistentes de importação/exportação: 16 MB, 30 categorias próprias, 500 palavras por categoria. A validação ocorre antes de alterar o estado. Texto é escapado na interface. Dados não sincronizam entre aparelhos; não há analytics, fontes remotas nem IA durante as partidas.

## Organização

- dist/game.js: sorteio, filtros, regras e validações puras.
- dist/state.js e dist/storage.js: modelo, migração, backups e persistência.
- dist/main.js, dist/views.js, dist/views-extra.js: navegação e telas.
- dist/pwa.js e scripts/sw-template.js: offline, atualização segura e tela acesa quando suportada.
- dist/bible.json (200), catholic.json (200), general.json (320): catálogo separado, IDs estáveis, três dificuldades.

Critérios e referências editoriais: [EDITORIAL.md](EDITORIAL.md). Para revisar: node scripts/hints-report.mjs [categoria]; para aplicar TSV com id e dica: node scripts/apply-hints.mjs arquivo.tsv.

## Validação da versão 1.1.0

33 testes automatizados cobrem as 980 entradas, sorteios, filtros, repetição, papéis, pontuação, IDs, migração, recuperação parcial, cópia anterior, concorrência, backups inválidos e um backup com 15.000 entradas acima do limite antigo de 2 MB. Testes no navegador incluem 3, 7 e 15 participantes, dica desligada, dois impostores, ocultação ao recarregar, persistência e desfazer de pontuação, encontros arquivados e distribuição offline com o servidor desligado.

A instalação real, a retomada pelo seletor de aplicativos e o modo avião precisam de conferência no iPhone físico, indisponível neste ambiente.
