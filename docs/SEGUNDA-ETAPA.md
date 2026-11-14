# Segunda etapa — integrações reais

Os contratos pequenos em `src/shared/providers.ts` não têm implementação de cobrança/fiscal. Não há mock apresentado como serviço real. Venda, estado do pagamento externo e documento fiscal devem ser entidades/estados separados.

## Informações futuras

- CNPJ, inscrição estadual, regime e orientação do contador.
- Estado de emissão, credenciamento, certificado, CSC, contingência e ambiente de homologação.
- Emissão NFC-e atual ou futura, prestador fiscal, custos e manutenção.
- Adquirente, modelo exato da maquininha, APIs habilitadas, TEF/pinpad e custos de integração.
- Conta/banco Pix, autenticação, confirmação e requisitos de webhook.
- Impressora (marca/modelo, conexão, driver, largura, comandos suportados).
- Balança (modelo, protocolo, porta e regras para etiquetas/peso).
- Internet e contingência; computador de caixa e política de backup.
- Necessidade de consulta por outros dispositivos da rede, usuários e autenticação.

## Regras que a integração deve preservar

1. Pagamento aprovado com nota rejeitada **não gera nova cobrança**. Corrigir/consultar o documento separadamente.
2. Resposta desconhecida exige consulta pelo identificador externo antes de repetir.
3. Criação/reembolso têm chaves de idempotência próprias e referências externas persistidas.
4. Cancelamento fiscal e estorno financeiro são diferentes de cancelar rascunho ou devolver estoque.
5. Credenciais ficam no processo confiável, fora do renderer; usar armazenamento seguro do sistema operacional quando aplicável.
6. Webhooks podem exigir serviço público adicional, fora do aplicativo offline.
7. Acesso futuro por rede passa por API autenticada no computador principal, nunca pelo compartilhamento do SQLite ativo.

Nenhuma escolha fiscal ou de adquirente foi presumida nesta etapa. Validar contratos, custos e requisitos vigentes quando esses dados forem fornecidos.
