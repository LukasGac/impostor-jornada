# Como contribuir

Valeu por querer melhorar o Impostor da Jornada. O caminho é sempre por Pull Request.

## Passo a passo

1. Faça um **fork** do repositório (botão *Fork* no GitHub) e clone o seu fork.
2. Crie uma branch com um nome que diga o que ela faz:
   `git checkout -b palavras-novas-esportes`
3. Faça a mudança. Use **Node.js 24**; para jogar e testar não há pacotes para instalar.
4. Verifique antes de enviar:

   ```sh
   npm run build     # regenera release.js, release.json e sw.js em dist/
   npm test          # todos os testes precisam passar
   npm start         # prévia em http://127.0.0.1:4173
   ```

5. Faça commit, envie para o seu fork e abra o PR contra `main` deste repositório.

O GitHub roda os testes no seu PR automaticamente. Quando o PR for aceito, o site
(https://impostor-da-jornada.jornadajovemfoz.workers.dev) atualiza sozinho em cerca de um minuto.

## O que torna um PR fácil de aceitar

- **Um assunto por PR.** Palavras novas num PR, correção de bug em outro.
- **Diga o porquê**, não só o quê. Se mudou algo na tela, anexe um print.
- **Testes passando.** Se corrigiu um bug, inclua um teste que falhava antes.
- **Não edite à mão** `dist/release.js`, `dist/release.json` nem `dist/sw.js` — rode `npm run build`.
- **Palavras e dicas** seguem o [EDITORIAL.md](EDITORIAL.md): a dica do impostor é indireta, concreta e não entrega a palavra.

## Achou um problema mas não quer programar?

Abra uma *Issue* descrevendo o que aconteceu, o que esperava e em qual aparelho/navegador.
