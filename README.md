# BeBee Finanças · Dashboard de gestão

Dashboard financeiro (receitas, despesas, lucro, resultado por empresa, projeto, grupo de contas e centro de custo) que roda direto no navegador.

> ⚠️ **Nunca envie para este repositório o CSV ou o Excel com dados reais.** O repositório é público. Ao arrastar arquivos pelo site do GitHub ("Add file > Upload files"), nada é bloqueado: o `.gitignore` não vale nesse caso. Envie só os arquivos do site e o `dados/exemplo.csv`.

**Este repositório não contém dados reais.** Só há `dados/exemplo.csv`, com números fictícios. Os dados da empresa ficam no seu computador: ao abrir o site, você escolhe o CSV e ele é lido só pelo navegador, sem ser enviado para lugar nenhum.

## O que tem aqui

| Arquivo | Para que serve |
|---|---|
| `index.html` | A página do dashboard |
| `estilo.css` | Cores e layout (claro e escuro) |
| `dashboard.js` | Lê o CSV, calcula e desenha os gráficos e tabelas |
| `d3.min.js` | Biblioteca de gráficos (D3), incluída para o site funcionar sem depender de outro servidor |
| `dados/exemplo.csv` | Dados fictícios para testar |
| `converter_omie.py` | Converte a exportação do Omie no CSV que o dashboard lê |
| `.gitignore` | Só para quem usa o git no computador: evita enviar planilhas e CSVs reais com `git add`. **Não protege envios pelo site do GitHub.** |

## Passo a passo: publicar no GitHub Pages

1. **Deixar o repositório público.** No GitHub, abra o repositório, vá em *Settings* > *General*, desça até *Danger Zone* e clique em *Change visibility* > *Make public*. (No plano gratuito, o GitHub Pages só funciona em repositório público. Por isso nenhum dado real fica aqui.)
2. **Ligar o GitHub Pages.** Em *Settings* > *Pages*, em *Build and deployment*, escolha *Source: Deploy from a branch*, depois *Branch: main* e a pasta */ (root)*, e clique em *Save*.
3. **Esperar 1 a 2 minutos.** O endereço aparece no topo da página *Pages*, no formato `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.
4. **Abrir o site** e clicar em *Usar dados fictícios de exemplo* para conferir, ou em *Escolher arquivo CSV* para ver os dados reais (só no seu navegador).

## Passo a passo: atualizar os dados todo mês

1. No Omie, gere o relatório *Finanças > Contas a Pagar e a Receber > Por Categoria*, por data de emissão, com Contas a Pagar e a Receber, e exporte para Excel.
2. No seu computador, rode o conversor (precisa do Python e do pacote `openpyxl`):
   ```
   pip install openpyxl
   python converter_omie.py pivot.xlsx --empresa "Nome da Empresa" --saida lancamentos.csv
   ```
   O conversor mostra quantos lançamentos gravou. Confira se o total bate com o do relatório.
3. Abra o site e escolha o `lancamentos.csv`.

Para usar o dashboard sem internet: baixe o repositório (*Code* > *Download ZIP*), coloque seu CSV em `dados/lancamentos.csv` e abra o `index.html` por um servidor local (`python -m http.server` na pasta e depois `http://localhost:8000`). Se você usa o git no computador, o `.gitignore` impede que esse arquivo seja enviado; pelo site do GitHub, cuide para não arrastá-lo.

## Passo a passo: mudar o dashboard

- Textos e seções: `index.html`.
- Cores: as variáveis no início de `estilo.css` (`--c0` receitas, `--c1` despesas, `--c2` lucro).
- O que fica fora do resultado (transferências, distribuição de lucros, investimentos, empréstimos): as listas `FORA_GRUPOS` e `FORA_CATEGORIAS` no início de `dashboard.js`.

Para editar pelo próprio site do GitHub: abra o arquivo, clique no lápis (*Edit*), altere e clique em *Commit changes*. O GitHub Pages atualiza o site em 1 a 2 minutos.

## Formato do CSV

`mes,empresa,projeto,centro_custo,tipo,categoria,valor,grupo`

- `mes`: AAAA-MM
- `tipo`: `Receita` ou `Despesa`
- `valor`: positivo, com ponto decimal
- `projeto` e `centro_custo` vazios viram "Sem projeto" e "Sem departamento"


