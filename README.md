# SuperERP Mercadinho

Aplicativo de caixa local para um mercadinho com **uma instalação e uma gaveta de dinheiro**. Electron + React + TypeScript + SQLite. Funciona sem internet depois de instalado.

A versão 0.2 registra pagamentos conferidos manualmente e imprime **comprovantes não fiscais**. Não cobra na maquininha, não confirma Pix, não emite NFC-e e não estorna valores na adquirente.

## O que está implementado

- Cadastro de produtos, códigos de barras com zeros à esquerda, UN/KG, custo opcional, mínimos e inativação.
- Caixa com busca/leitor USB em modo teclado, peso digitado, descontos, rascunho persistente, suspensão e retomada.
- Dinheiro, Pix manual, débito e crédito externos; pagamentos divididos e troco somente em dinheiro.
- Venda atômica e idempotente; cópia histórica de itens, preços e custos; estoque e dinheiro gravados juntos.
- Abertura, reforço, sangria e fechamento com contagem antes da diferença.
- Entradas por embalagem, fornecedor opcional, perdas e inventário com conferência do saldo.
- Histórico, filtros, devoluções parciais/totais, reembolso manual e escolha entre estoque e descarte.
- Proprietário, gerente e operador; senhas com scrypt; chave individual de recuperação; auditoria.
- Configuração de nome, logo, cor, fuso, impressão 58/80 mm, vias e impressão automática opcional.
- Prévia, impressão pelas impressoras do sistema e PDF de venda, devolução e fechamento.
- Login novo pela tela de entrada: no mesmo estoque (com autorização do dono) ou num estoque novo, com banco, caixa e backup separados.
- Backup SQLite consistente, cópia diária, destino externo, retenção e restauração controlada.
- Estoque e histórico de vendas em Excel, todo dia ao abrir, na pasta `Backup` ao lado do sistema (pode ser na rede).
- Foto quadrada e leve por produto, com enquadramento na própria tela.
- Editor livre do comprovante (textos, posições, letras, imagens), com vários modelos salvos.
- Importação CSV com mapeamento/prévia/criar/atualizar e exportações.
- Relatórios de vendas, descontos, devoluções, pagamentos, reposição, movimentos, diferenças e margem bruta estimada.

## Versão web (navegador)

O mesmo sistema também roda no navegador, sem instalar nada:
**https://guilhermiitoo.github.io/SuperERP-Mercadinho/app/**

Na primeira visita ele já abre o "JN Comercial" de teste, com 107 produtos e 30 dias
de vendas fictícias (logins na tela de entrada). Na web os dados ficam no navegador: faça backup com
frequência. Detalhes, diferenças e cuidados em [docs/VERSAO-WEB.md](docs/VERSAO-WEB.md).

## Executar no computador de desenvolvimento

Instale Node.js 24 e Git. No PowerShell, em uma pasta onde deseja guardar o projeto:

```powershell
git clone https://github.com/guilhermiitoo/SuperERP-Mercadinho.git
cd SuperERP-Mercadinho
git switch claude/dazzling-thompson-6abo20
npm ci
npm run dev
```

A primeira instalação de dependências requer internet. O aplicativo pronto opera localmente, sem CDN ou fontes remotas.

Crie seu estabelecimento e senha na primeira abertura. **Anote a chave de recuperação** exibida uma única vez. O ambiente real começa sem produtos fictícios.

## Experimentar a demonstração

No ambiente de desenvolvimento, use **Experimentar demonstração separada** na tela de entrada, ou execute:

```powershell
npm run demo
```

Os logins de teste são os mesmos da versão web e os dados são fictícios, em outro banco e perfil. O programa instalado não oferece a demonstração. Na tela de entrada da demonstração, use **Voltar ao ambiente real**.

## Validar e gerar o pacote do Windows

```powershell
npm run build
npm test
npm run test:ui
npm run pacote
```

`npm run pacote` monta `release/JN Comercial` (e o `.zip`, no Linux): o `JN Comercial - Caixa.bat` do lado de fora e as pastas Backup, Logins, Manual e Sistema. O `.bat` vem de `windows/abrir.bat`. Quando a pasta está na rede ou em pendrive, ele roda o programa de uma cópia em `%LOCALAPPDATA%\JN Comercial\Sistema`. `test:ui` abre o Electron, percorre o caixa e salva capturas em `test-results/`.

O workflow `Verificar aplicativo` repete tudo num Windows e abre o pacote por uma unidade de rede (`scripts/smoke-pacote.mjs`).

## Dados e uso

No Windows: `%APPDATA%\supererp-mercadinho\data\mercadinho.sqlite`. Demonstração: perfil com sufixo `-demo`. O local pode variar conforme o nome do aplicativo resolvido pelo Electron; o código usa `app.getPath('userData')`. Backups locais ficam em `data\backups`. Instalação e dados são separados.

Não coloque o banco ativo na rede, OneDrive ou outra pasta sincronizada. Atualização/desinstalação não apaga deliberadamente os dados. O arquivo local não é criptografado; proteja a conta e o disco do computador. Uma pessoa com controle administrativo do computador pode alterar arquivos.

## Documentação

- **[Guia de instalação e uso — JN Comercial](docs/GUIA-JN-COMERCIAL.md)** (comece por aqui)
- [Plano e escopo](docs/PLANO.md)
- [Arquitetura](docs/ARQUITETURA.md)
- [Regras de negócio](docs/REGRAS-DE-NEGOCIO.md)
- [Instalação](docs/INSTALACAO.md)
- [Manual do operador](docs/MANUAL-DO-OPERADOR.md)
- [Backup e restauração](docs/BACKUP-E-RESTAURACAO.md)
- [Impressoras](docs/IMPRESSORAS.md)
- [Testes e limitações](docs/TESTES.md)
- [Segunda etapa](docs/SEGUNDA-ETAPA.md)
- [Equipamentos](docs/EQUIPAMENTOS.md)

Esta é uma primeira versão para avaliação em demonstração e homologação. A integração fiscal e a validação com equipamentos reais permanecem pendentes.
