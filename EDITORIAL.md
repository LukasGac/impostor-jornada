# Catálogo editorial

980 pares de palavra/dica originais, de uso familiar e em português brasileiro. Todas as categorias têm três dificuldades. A Bíblia aparece selecionada por padrão, com fácil e médio ativos, e dica do impostor ligada.

| Categoria | Fácil | Média | Difícil | Total |
|---|---:|---:|---:|---:|
| Bíblia | 78 | 88 | 54 | 220 |
| Santos e Santas | 24 | 24 | 12 | 60 |
| Sacramentos e Celebrações | 24 | 24 | 12 | 60 |
| Maria e Devoções | 24 | 24 | 12 | 60 |
| Pastorais e Grupos | 24 | 24 | 12 | 60 |
| Cada uma das oito categorias gerais | 24 | 24 | 12 | 60 |
| Natal (especial da época) | 16 | 16 | 8 | 40 |

## Critérios

- Palavras e expressões identificáveis e próprias para conversa. “Difícil” inclui termos menos familiares, sem transformar a brincadeira em prova de catequese.
- Dicas concretas e do mundo da palavra: objeto, lugar, ação, cena ou característica que alguém que conhece a palavra diria como pista. Nada de virtude abstrata ("Confiança", "Encontro"), que não ajuda o impostor a entrar na conversa.
- Teste de associação: sabendo só a categoria e a dica, devem caber várias palavras plausíveis. É uma avaliação editorial, não uma garantia de quantidade exata. Se só cabe uma, a dica é óbvia; se cabe qualquer uma, é vaga. Palavras difíceis podem ter dica um pouco mais próxima.
- Cada dica é única na categoria e aparece no máximo 2 vezes no catálogo inteiro (verificado por teste).
- Dicas não são definições, citações nem afirmações de doutrina, e devem ser fiéis ao texto ou à biografia do campo `reference`.

| Palavra | Dica revisada | Associação de jogo |
|---|---|---|
| Jonas | Embarcação | Cena compartilhada por diversas narrativas bíblicas |
| Gênesis | Famílias | Assunto presente em diferentes livros |
| São Jorge | Armadura | Elemento que também lembra outros santos e personagens |
| Paris | Café na calçada | Cena de cidade que permite diferentes associações |

- Sem resposta contida na dica, sem dica contida na resposta e sem duplicatas normalizadas. Os testes verificam essas condições em todo o catálogo.
- Bíblia: personagens, acontecimentos, lugares, objetos e livros da tradição católica, incluindo deuterocanônicos. Livros e personagens homônimos são distinguidos quando necessário.
- Santos: priorizados santos posteriores ao período bíblico. Referências oficiais ou temáticas aparecem nos registros; referências gerais não comprovam cada detalhe de uma biografia.
- Maria e devoções: títulos, orações e práticas católicas. Referências temáticas não significam declaração sobre aprovação de uma aparição.
- Vida da Igreja: comunidade, ministérios e vivência pastoral. Não foram inventadas atividades ou tradições particulares do retiro Jornada Jovem.

## Fontes de conferência

- [Arquivo da Santa Sé — Bíblia e Catecismo](https://www.vatican.va/archive/index.htm).
- [Catecismo, revelação e Sagrada Escritura (§§50–141)](https://www.vatican.va/archive/cathechism_po/index_new/p1s1c2_50-141_po.html).
- [Catecismo — celebração e sacramentos](https://www.vatican.va/archive/cathechism_po/index_new/index-seconda-parte_po.html).
- [CNBB — Palavra de Deus](https://www.cnbb.org.br/palavra-de-deus/).
- [Daniel na Nova Vulgata](https://www.vatican.va/archive/bible/nova_vulgata/documents/nova-vulgata_vt_danielis_lt.html) e [Êxodo](https://www.vatican.va/archive/bible/nova_vulgata/documents/nova-vulgata_vt_exodus_lt.html).
- Documentos, biografias e celebrações da Santa Sé indicados individualmente no catálogo católico.

Referências bíblicas usam abreviações usuais em português; as dicas não reproduzem versículos de traduções comerciais. A conferência é editorial, sem pretensão de aprovação eclesiástica. O projeto tem identidade e conteúdo próprios e não reutiliza ativos ou dados do aplicativo citado como referência de mecânica.

## Revisão da versão 1.1.0

As 720 associações foram revistas; 714 dicas foram alteradas, preservando palavras, IDs e dificuldades. O jogo oferece uma dica equilibrada por entrada, com opção de desligá-la. Não há intensidade alternativa. Referências foram corrigidas ou ampliadas quando necessário. A conferência de fontes foi seletiva: não representa auditoria individual de todos os links nem aprovação eclesiástica. Alguns sites podem restringir acesso automatizado. O jogador pode marcar dica óbvia, confusa ou palavra desconhecida e ocultar a palavra no próprio aparelho.

## Ampliação de dezembro de 2026

Entraram 220 palavras novas (de 720 para 940): 20 na Bíblia, 10 em cada categoria de fé e 20 em cada categoria geral, mantendo a proporção de fácil, médio e difícil. As dicas seguem as mesmas regras: não contêm a palavra, não se repetem na categoria e aparecem no máximo duas vezes no catálogo. Nas palavras novas de Santos e Santas, a referência é a data da memória ou festa litúrgica; nas demais categorias de fé, passagens bíblicas, parágrafos do Catecismo (CIC), cânones do Código de Direito Canônico e números da Instrução Geral do Missal Romano (IGMR). Essas referências devem ser conferidas antes de cada nova revisão editorial.

## Especial de Natal

Categoria sazonal com 40 palavras (16 fáceis, 16 médias e 8 difíceis), em destaque no topo da escolha de temas como "Especial da época". Mistura a festa religiosa (presépio, Missa do Galo, Epifania, lapinha, pastoril, auto de Natal) e a festa em família (ceia, amigo secreto, panetone, décimo terceiro). Palavras de Natal que já existiam em outras categorias, como Belém, Manjedoura, Reis Magos, Pastores de Belém e Advento, ficaram onde estavam para não haver duplicatas. A categoria pode ser escondida fora de época removendo `season` ou a entrada em `dist/categories.js`; os registros continuam em `dist/general.json`.
