# Testes

## Entrega 0.2.0

- Testes automáticos do núcleo, da versão web e da tela do Electron em Linux e em Windows (GitHub Actions).
- Pacote aberto pelo `JN Comercial - Caixa.exe` numa unidade de rede do Windows (`S:`, compartilhamento da própria máquina): primeira configuração, foto de produto, planilhas, banco, logins e reabertura (`scripts/smoke-pacote.mjs`).
- Planilhas lidas por um leitor independente (openpyxl).
- Ainda sem homologação: impressora térmica física, leitor físico, antivírus do cliente e servidor de rede real.

## Entrega 0.1.0

## Resultados executados nesta entrega

Ambiente Linux, Node 24.22.1, Electron 45.3.2. O Node embutido do Electron foi executado em modo Node e confirmou a API `DatabaseSync`/`backup` (Node 24.22.2).

| Verificação                                                        | Resultado                                                                         |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| TypeScript estrito + bundles Electron/React (`npm run build`)      | Passou                                                                            |
| Testes automatizados (`npm test`)                                  | 19 passaram, zero falhas                                                          |
| Fluxo React via JSDOM e SQLite real                                | Passou: setup → abertura → leitura → venda → comprovante → devolução → fechamento |
| Pacote Linux (`npm run dist:linux`)                                | Gerado em `release/linux-unpacked`                                                |
| Montagem de aplicativo Windows                                     | `win-unpacked` gerado; NSIS **não concluído**, `spawn wine ENOENT` no Linux       |
| Electron visual/Playwright (`npm run test:ui`)                     | Tentado, bloqueado por `socket() failed: Operation not permitted` no ambiente     |
| Chromium headless para captura                                     | Também bloqueado pela restrição de sockets                                        |
| Auditoria npm de dependências de produção (`npm audit --omit=dev`) | Zero vulnerabilidades reportadas na execução                                      |
| Instalação, atualização e desinstalação no Windows                 | Pendente                                                                          |
| Impressora, gaveta, leitor e balança físicos                       | Pendente / balança e gaveta não integradas                                        |

JSDOM verifica eventos e integração dos componentes com o serviço, **não verifica layout, CSP, IPC real nem aparência em tela**. O teste Electron incluído existe para essas verificações em máquina compatível; não foi apresentado como aprovado neste ambiente.

## Cobertura de regras

Os 19 testes agrupam vários cenários:

1. Dinheiro brasileiro, pesos, arredondamento, rateio e soma dos descontos.
2. Pagamento dividido, valor entregue/aplicado/troco, falta de pagamento e rejeição de troco em Pix/cartão.
3. Venda e snapshots históricos preservados após mudança de nome, preço e custo.
4. Falha injetada após baixa de estoque e antes do commit: nada parcial fica gravado, inclusive após reabrir SQLite.
5. Repetição de checkout retorna o mesmo identificador, sem duplicar dinheiro/estoque.
6. Estoque insuficiente, soma de linhas repetidas, produto inativo e exceção autorizada/auditada.
7. Rascunho/suspensão e recuperação depois de reabrir banco.
8. Devolução parcial, limite, repetição, descarte e soma exata de centavos no reembolso completo.
9. Fechamento com diferença e devolução no caixa atual preservando fechamento anterior.
10. Permissões no serviço: operador sem custo, desconto, mudança de preço, relatório ou administração.
11. Conversão de embalagem, inventário com saldo esperado e bloqueio de perda superior ao saldo.
12. CSV com aspas/separadores, zeros à esquerda, duplicidade, atualizar/criar, validação atômica e fórmulas perigosas na exportação.
13. Backup por API, integridade, restauração, logout após restauração, arquivo incompatível e destino externo ausente.
14. Backup diário pendente, versão superior de banco, cópia preventiva antes da migração e isolamento real/demo.
15. HTML de comprovante escapado e falha simulada de impressão sem duplicar venda/pagamento. O spooler físico não foi testado.
16. Fuso de Manaus perto da meia-noite, custo ausente, venda gratuita e limites de valores/datas.
17. Senha hash, proprietário obrigatório, chave de recuperação de uso único e rotação.
18. Restauração de cópia que continha turno aberto, exigindo caixa atual fechado.
19. Fluxo React de um turno completo via eventos, contra o serviço real e SQLite temporário.

## Reproduzir

```sh
npm ci
npm run build
npm test
npm run test:ui
```

O teste visual precisa de sessão gráfica funcional. `scripts/smoke.mjs` usa dados temporários e demo, ajusta a janela para 1366×768 e captura caixa, pagamento, comprovante, produtos e fechamento. Também verifica a presença da bridge e ausência de `window.require` no renderer. Nunca aponta para os dados reais.

## Antes de colocar no balcão

- Revisar as cinco capturas e estados vazios/erros, tabulação e foco em Windows real.
- Instalar, atualizar mantendo o banco e desinstalar sem apagar os dados.
- Testar leitor USB com Enter e códigos com zeros à esquerda.
- Testar cupons 58/80 mm curtos/longos, falta de papel, driver offline, segunda via e PDF.
- Ensaiar desligamento inesperado, recuperação do rascunho e recuperação a partir do backup externo.
- Medir desempenho com volume representativo de produtos e histórico.
- Confirmar a operação fiscal separada com o responsável antes do uso comercial; o software não é emissor fiscal nesta etapa.
