# Versão web (navegador e GitHub Pages)

A versão web é o **mesmo SuperERP Mercadinho** rodando dentro do navegador, sem instalar nada.
Endereço no GitHub Pages: `https://guilhermiitoo.github.io/SuperERP-Mercadinho/app/`

## Como funciona

As telas (`src/renderer`) e as regras de negócio (`src/core/service.ts`) são **as mesmas** do aplicativo
de desktop. As telas só falam com o sistema por `window.erp.call(...)`. No desktop essa porta é o
Electron; na web é `src/web/api.ts`, que roda o núcleo no próprio navegador.

| Parte | Desktop (Electron) | Web |
|---|---|---|
| Banco de dados | `node:sqlite` (arquivo no computador) | `sql.js` (SQLite em WebAssembly) salvo no IndexedDB |
| Senhas | `node:crypto` scrypt | `@noble/hashes` scrypt, **mesmo formato** |
| Backup | Arquivo + cópia diária + pasta externa | **Download** de um arquivo `.sqlite` |
| Restaurar | Escolher arquivo `.sqlite` | Escolher arquivo `.sqlite` (o atual é baixado antes) |
| Impressão / PDF | Impressora escolhida, sem diálogo | Janela de impressão do navegador ("Salvar como PDF") |
| Exportar CSV | Escolher onde salvar | Download |

O arquivo de backup é o mesmo SQLite nos dois: **um backup feito na web abre no desktop e vice-versa.**

Arquivos da versão web: `src/web/` (código), `scripts/build-web.mjs` (montagem) e `app/` (resultado
publicado no GitHub Pages — gerado, não editar à mão).

## Ambiente de demonstração com dados de teste

Na **primeira visita** a versão web já abre a demonstração e cria automaticamente (`src/web/seed.ts`).
O ambiente real, vazio, fica em **Voltar ao ambiente real**, na tela de login. A demonstração tem:

- "JN Comercial" de teste com 4 usuários: `dono` / `mercado123` (proprietário), `gerente` / `gerente123`,
  `joao` / `caixa1234` e `ana` / `caixa1234` (operadores);
- 107 produtos em 9 categorias, com EAN-13 válidos (3 com zeros à esquerda), itens por UN e KG;
- 31 dias de operação: ~900 vendas, dinheiro com troco, Pix, débito, crédito e pagamento dividido,
  descontos, reforços, sangrias, reposições de fornecedores, perdas e 3 devoluções;
- 2 fechamentos com diferença (sobra de R$ 2,50 e falta de R$ 7,80);
- produtos abaixo do mínimo, zerados e 2 inativos; o caixa de hoje fica **aberto**.

O painel **Logins de teste** (só na tela de login da demonstração) mostra as senhas, baixa um CSV de
exemplo para testar a importação e recria os dados do zero. Os dados da demonstração ficam separados
do ambiente real.

## Cuidados com os dados (ambiente real)

Os dados ficam **dentro do navegador** daquele computador:

- Limpar os dados de navegação, reinstalar o navegador ou o Windows **apaga as vendas e o estoque**.
- Chrome e Edge do mesmo computador não compartilham dados; outro computador também não.
- O sistema pede ao navegador para não apagar os dados sozinho e mostra um aviso quando o último
  backup tem mais de 3 dias. **Faça backup com frequência** (Configurações → Fazer backup) e guarde o
  arquivo em um pendrive ou na nuvem.

Para um caixa em uso diário, o aplicativo de desktop continua sendo a opção mais segura (cópia diária
automática e pasta externa).

## Desenvolvimento

```powershell
npm run build:web   # gera a pasta app/
npm run test:web    # teste de ponta a ponta no navegador (Playwright)
npm test            # inclui tests/web.test.ts (sql.js, senhas e dados de teste)
```

Para ver no computador, sirva a pasta do projeto e abra `/app/` (por exemplo `npx serve .`).
Abrir `app/index.html` direto pelo Explorer não funciona: o navegador bloqueia o WebAssembly em `file://`.

Depois de mudar telas ou regras, rode `npm run build:web` e faça commit da pasta `app/` para o
GitHub Pages publicar a versão nova.
