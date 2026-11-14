# Plano de entrega — etapa local

O repositório foi inspecionado na revisão `fc25eca97e8d35e0a59d721b206f5dbc7733bdc6`; a árvore da branch main estava vazia. A implementação foi criada em `codex/mercadinho-local`, sem reintroduzir o index.html removido anteriormente.

## Sequência adotada

1. Contratos validados, esquema SQLite e migração versionada.
2. Venda completa com snapshots históricos, dinheiro/estoque atômicos e idempotência.
3. Rascunhos, suspensão, estoque, devoluções e fechamento.
4. Interface React centrada no caixa e navegação por teclado.
5. Impressão não fiscal, backup/restore, CSV e relatórios.
6. Segurança do Electron, contas, recuperação e auditoria.
7. Testes, empacotamento e documentação.

## Premissas

Um computador, um caixa aberto por vez, Windows como destino de distribuição. O desenvolvimento e os testes automatizados desta entrega ocorreram em Linux. Fuso inicial America/Manaus, editável. Unidade UN e KG com escala de milésimos. Nome, cor e logo editáveis.

## Escopo e limitações deliberadas

Pagamentos são registros manuais. Produtos por peso usam digitação manual. Clientes são identificação opcional na própria venda; não há cadastro completo/CRM, fiado ou dívida. Gerentes/proprietários têm permissões por perfil, sem editor de permissões individuais. As exceções de estoque/preço exigem motivo e conta autorizada; não há popup de senha de gerente dentro da conta de operador. Trocar conta mantém os rascunhos do operador de origem, que apenas ele pode retomar.

Não há restaurantes, delivery, acesso remoto ou servidor de rede. Logo é PNG/JPEG de até 280 KB. Importação limitada a 5.000 linhas. Venda limitada a 300 linhas e R$ 1.000.000,00. Relatórios da primeira versão percorrem registros locais e devem ser medidos antes de uso com volumes grandes.

## Homologação pendente

Verificação visual em Electron real a 1366×768, instalação/atualização/desinstalação no Windows, leitor USB, impressora 58/80 mm e recuperação após queda de energia do equipamento. O roteiro automatizado de interface está incluído, mas exige um ambiente que permita abrir o Electron. Consulte TESTES.md.
