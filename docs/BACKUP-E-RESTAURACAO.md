# Backup e restauração

Backup completo é um SQLite consistente criado pela API `backup` de `node:sqlite`, com verificação de integridade. Não é uma exportação CSV e não é uma cópia ingênua do arquivo principal enquanto o WAL está ativo.

- Local: `data/backups` dentro do perfil persistente.
- Externo: `Backup\Banco de dados`, na pasta onde está o `JN Comercial - Caixa.exe` (pode ser na rede), ou outra pasta escolhida pelo proprietário.
- Excel: `Backup\Estoque` e `Backup\Vendas`, um arquivo por dia com o estoque e todo o histórico de vendas. São para consulta; a restauração usa somente o `.sqlite`.
- Manual: botão Fazer backup.
- Diário (banco e Excel): executa ao iniciar ou no primeiro login do dia, se pendente, e verifica a cada minuto enquanto aberto. Não há serviço que execute com computador desligado.
- Retenção: 3 a 90 cópias por destino, por nome de arquivo gerado pelo aplicativo.
- Antes de atualização, migração e restauração: cópia preventiva.

Se o destino externo estiver ausente, a cópia local permanece e o resultado mostra a falha externa. A data da última cópia externa não é inventada/avançada. Nunca confunda duas pastas no mesmo disco com proteção contra falha desse disco.

## Restaurar

1. Entre como proprietário e feche o caixa atual.
2. Escolha Restaurar e selecione um arquivo `.sqlite` pelo diálogo nativo.
3. Confirme a substituição. A aplicação verifica integridade, versão, tabelas, chaves estrangeiras, proprietário ativo e ambiente real/demo.
4. É criada cópia do estado atual. O candidato é copiado por API para arquivo temporário; o banco é fechado e substituído, com rollback em caso de erro detectado.
5. A integridade é checada novamente e a sessão é encerrada. Entre com uma conta/senha que existia no backup.

O backup devolve toda a instalação ao estado da cópia, inclusive usuários, configurações e rascunhos. Se continha caixa aberto, esse caixa volta aberto e deve ser reconciliado. Vendas posteriores à data da cópia não são combinadas automaticamente. A chave de recuperação passa a ser aquela da época do backup.

## Ensaio seguro

Faça um turno fictício no ambiente de demonstração, feche-o, faça backup, altere um produto, restaure e confira a volta do nome anterior. Real e demonstração não aceitam backup um do outro. Para testar um backup real sem substituir a operação, use uma instalação separada em outro perfil de usuário Windows.

Testes de falha lógica foram executados; queda de energia durante substituição de arquivos ainda precisa de homologação em equipamento real. Conserve os arquivos preventivos e não remova um `.rollback` remanescente sem avaliação técnica.
