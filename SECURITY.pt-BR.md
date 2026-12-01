# Política de Segurança

> Read in English: [SECURITY.md](SECURITY.md)

O PapyrusPDF abre documentos que podem vir de qualquer pessoa, por isso levamos relatos de segurança a sério. Obrigado por relatar de forma responsável.

## Versões com suporte

Somente a versão mais recente publicada no [GitHub Releases](https://github.com/lucaszuzu17/PapyrusPDF/releases/latest) recebe correções de segurança. As correções saem em uma nova versão; versões antigas não recebem correção. Se você usa uma versão antiga, atualize para a mais recente antes de relatar.

## Como relatar uma vulnerabilidade

Por favor, **não** abra uma issue pública para uma vulnerabilidade.

Relate de forma privada pelo GitHub:

1. Abra a aba **Security** do repositório.
2. Clique em **Report a vulnerability** (ou vá direto ao [formulário de relato privado](https://github.com/lucaszuzu17/PapyrusPDF/security/advisories/new)).
3. Descreva o problema, a versão do PapyrusPDF, a sua versão do Windows e os passos para reproduzir. Se um PDF específico causa o problema, anexe uma amostra mínima.

Somente o mantenedor vê o relato. Se o formulário não estiver disponível, abra uma issue pública dizendo apenas que você tem um relato de segurança e pedindo um canal privado, sem nenhum detalhe do problema.

## O que está no escopo

O PapyrusPDF é um aplicativo desktop para Windows sem servidores, contas ou serviços online. No escopo:

- O aplicativo e o instalador como publicados no GitHub Releases.
- Um documento (PDF, imagem, HTML ou Markdown) que faça o aplicativo executar código, ler ou gravar arquivos que o usuário não escolheu, ou falhar de um jeito que perca dados.
- Qualquer forma de o aplicativo enviar dados para fora do computador. O aplicativo deve ser 100% offline, então qualquer conexão de rede é um bug.
- Assinatura digital ou verificação de assinatura dando um resultado errado.
- Formas de abusar das interfaces entre processos do aplicativo, ou de fazer o aplicativo publicado executar código de fora pelo gancho dos testes de clique, que só o build de teste deve ter.

Fora do escopo:

- Problemas que exigem um atacante que já controla o computador ou a conta do usuário.
- O aviso do Windows SmartScreen na primeira execução: o instalador ainda não tem assinatura de código (está na lista de ideias).
- Vulnerabilidades em bibliotecas de terceiros (MuPDF, Electron, ONNX Runtime, tesseract.js, node-forge) que não afetam o PapyrusPDF. Relate-as ao próprio projeto da biblioteca; avise-nos se o PapyrusPDF for afetado.

## O que acontece depois do relato

- O mantenedor lê o relato, pode fazer perguntas no aviso privado e confirma se é uma vulnerabilidade.
- A correção é preparada de forma privada e publicada em uma nova versão. Depois o aviso se torna público, com crédito para você, a menos que prefira o contrário.
- O PapyrusPDF é mantido por uma única pessoa no tempo livre, então não há prazo de resposta garantido, mas relatos de segurança vêm primeiro.
