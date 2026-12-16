# Gestão MMT — TPV (v9.9 "anti-gargalo")

Sistema de gestão de pedidos, produção, PCM, warehouse e acompanhamento, feito em um único arquivo HTML.

**Não faz parte do caixa do mercadinho.** Está aqui apenas para ser preservado.

## Origem

- Enviado originalmente para `guilhermiitoo/SuperERP` em 24/10/2026 (commit `c68c6d7`) com o nome
  `Gestao_MMT_v9_9_anti-gargalo (3).html`.
- Removido de lá em 13/11/2026 (commit `dc946c8`) e recuperado do histórico do Git sem nenhuma alteração no conteúdo.

O arquivo foi renomeado para `index.html` para poder ser publicado no GitHub Pages.

## Como abrir

No computador: abra `index.html` no navegador.

No GitHub Pages: em **Settings → Pages**, escolha **Deploy from a branch**, o branch deste arquivo e a pasta
`/ (root)`. O endereço fica `https://guilhermiitoo.github.io/SuperERP-Mercadinho/legado/gestao-mmt/`.
O arquivo `.nojekyll` na raiz faz o GitHub publicar os arquivos como estão, sem processá-los.

A página carrega bibliotecas de CDN (Tailwind, Lucide e
outras), então precisa de internet, e guarda os dados apenas no `localStorage` do navegador.

## Testar online (banco de teste)

O sistema só libera o login depois de conectar um arquivo de banco `.json`, que ele lê e grava. Para testar,
use o `banco-teste.json` desta pasta (um banco vazio):

1. Baixe o `banco-teste.json` e salve numa pasta do computador (ex.: Documentos).
2. Na tela de login, clique em **Selecionar Arquivo .JSON**, escolha esse arquivo e permita a edição.
3. Entre com `admin` / `adm123` (o administrador é criado sozinho quando o banco está vazio).

Funciona no Chrome ou no Edge do computador. Celular e Firefox não têm o recurso que o sistema usa para
gravar no arquivo.

## Atenção

O arquivo contém senhas padrão escritas no código (do administrador e a senha padrão de novos usuários).
Qualquer pessoa que abrir o código-fonte consegue lê-las. Se essas senhas forem usadas em algum lugar real,
troque-as.
