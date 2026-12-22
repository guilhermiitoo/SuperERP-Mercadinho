# Arquitetura

## Componentes

- `src/shared/contracts.ts`: esquema Zod por comando, tipos de entrada e bridge do preload.
- `src/core/database.ts`: SQLite, WAL, foreign keys, synchronous FULL, migração 1 e transação.
- `src/core/service.ts`: autenticação, permissões, vendas, estoque, caixa, devoluções e relatórios.
- `src/core/math.ts`: cálculos determinísticos em centavos e rateio.
- `src/core/backups.ts`: API SQLite backup, validação, retenção e restauração.
- `src/core/csv.ts`: parser com aspas, validação, mapeamento e proteção de exportações.
- `src/core/receipts.ts`: HTML escapado de comprovantes.
- `src/electron/main.ts`: ciclo da aplicação, IPC serializado, diálogos de arquivos e impressão.
- `src/electron/preload.ts`: única superfície `erp.call(command, input)`, sem SQL, caminhos arbitrários ou ipcRenderer exposto.
- `src/renderer/`: React; nenhuma dependência de Node, banco ou rede.

## Isolamento

`contextIsolation: true`, `nodeIntegration: false`, sandbox e webSecurity ativos. Navegações/popups bloqueados e permissões de sessão negadas. A origem IPC deve ser o frame principal da janela carregada pelo aplicativo. Toda entrada é revalidada por Zod e as permissões são aplicadas no serviço. SQL parametrizado; nomes dinâmicos de tabelas são uniões fechadas no código. CSP bloqueia rede, scripts inline e objetos. Comprovantes usam texto escapado e iframe sem scripts.

Nenhuma porta é aberta em produção. O renderer não escolhe o caminho de banco/backup/restauração/exportação: diálogos nativos no processo principal fazem essa seleção. As integrações futuras ficam em contratos independentes; credenciais não devem atravessar a bridge.

## SQLite e runtime

Usamos `node:sqlite`, disponível no Node embutido do Electron 45.3.2 (Node 24.22.2, verificado). Isso evita um módulo nativo de terceiros que precise ser recompilado para cada ABI do Electron. O módulo ainda pode emitir avisos de estabilidade conforme a versão de Node: revalidar a API ao atualizar o Electron. O lockfile fixa a resolução de dependências.

Dados reais e demo usam perfis distintos. `requestSingleInstanceLock` impede segunda instância do mesmo perfil. Não há concorrência de múltiplos terminais. Comandos IPC e backups automáticos são serializados numa fila. Transações de negócio são síncronas; a resposta de venda só acontece depois do commit.

## Persistência

Vendas, itens, pagamentos, devoluções, estoque, movimentos financeiros, auditoria e rascunhos são entidades separadas. Produtos não são removidos, apenas inativados. Uma venda nunca é apagada por devolução. Snapshot histórico inclui custo e preço da época. Migrações executam backup prévio e versão de banco superior é rejeitada.

Senha: scrypt com salt aleatório por hash. Recuperação: código aleatório de 80 bits por pessoa, de uso único. A pedido do dono, os códigos ficam legíveis no banco (e nas cópias) e na planilha da pasta `Logins`; quem lê esses arquivos consegue trocar a senha de qualquer conta. Após cinco tentativas falhas há espera local de 30 segundos. Isso não protege de ataques offline contra alguém com controle do disco. Não há senha mestra nem alegação de auditoria inviolável.
