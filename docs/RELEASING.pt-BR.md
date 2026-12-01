# Como publicar uma versão do PapyrusPDF

> Read in English: [RELEASING.md](RELEASING.md)

Uma versão do PapyrusPDF é um instalador para Windows, `PapyrusPDF-Setup-<versão>.exe`, publicado no [GitHub Releases](https://github.com/lucaszuzu17/PapyrusPDF/releases). Não há servidores, então não existe ambiente de homologação nem de produção. As versões são publicadas à mão, pelo dono do projeto, seguindo este checklist.

Veja também: [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md) para o fluxo do dia a dia e [ARCHITECTURE.pt-BR.md](ARCHITECTURE.pt-BR.md) para saber como o instalador é gerado.

## Antes de começar

- Você precisa de uma máquina Windows 10 ou 11 x64 com Node.js 24.2 ou mais recente e Git, preparada como em [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md).
- As versões seguem o Versionamento Semântico (`MAJOR.MINOR.PATCH`). As tags do Git são `vX.Y.Z`.
- A decisão do dono de publicar é a aprovação da versão. Não existe fluxo automatizado de publicação.

## Checklist de publicação

1. **Publique somente a partir do `main`, depois que as verificações estiverem verdes.** Atualize sua cópia com `git switch main` e `git pull` e confira no GitHub se o último commit do `main` tem a verificação verde.
2. **Aumente a versão e escreva o changelog.** Em um branch chamado `chore/release-vX.Y.Z`, rode `npm version X.Y.Z --no-git-tag-version` (ele muda a versão no `package.json` e no `package-lock.json`), mude o selo de versão e o nome do instalador no `README.md`, nos dois idiomas, e adicione uma entrada no `CHANGELOG.md` no estilo Keep a Changelog. Abra um pull request com o título `chore(release): vX.Y.Z`, faça o squash-merge quando as verificações estiverem verdes e rode de novo `git switch main` e `git pull`.
3. **Gere o instalador no Windows.** Rode `npm ci` e depois `npm run dist`. O instalador aparece como `dist/PapyrusPDF-Setup-X.Y.Z.exe`, e o aplicativo desempacotado em `dist/win-unpacked/`. Antes de empacotar, o comando confere se o build não tem o gancho dos testes de clique e para se encontrar um.
4. **Rode o teste de fumaça.** Rode `npm run dist:e2e` e depois `npm run e2e:dist`. O primeiro empacota o build de teste em `dist-test/`: o mesmo código mais o gancho de testes, que nunca é publicado. O segundo executa os testes de clique nele. Eles precisam do mouse e do teclado parados (veja "Testes de clique" em [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md)). Se falhar, interrompa a publicação (veja "Se uma verificação falhar").
5. **Abra o instalador publicado uma vez à mão.** Instale o `dist/PapyrusPDF-Setup-X.Y.Z.exe`, inicie o PapyrusPDF pelo Menu Iniciar, abra um PDF, faça uma edição, salve, abra o diálogo de impressão e feche o aplicativo. Este passo existe porque o teste de fumaça roda no build de teste, e não no instalador que os usuários baixam (ADR-004).
6. **Crie a tag e publique.** Rode `git tag vX.Y.Z` e `git push origin vX.Y.Z`. No GitHub, crie uma release a partir dessa tag, cole a entrada do `CHANGELOG.md` como notas, anexe o `PapyrusPDF-Setup-X.Y.Z.exe` e publique como a versão mais recente (latest).

## Se uma verificação falhar

- Se `npm run dist`, `npm run dist:e2e`, `npm run e2e:dist` ou a abertura manual falhar, não crie a tag e não publique.
- Corrija o problema em um pull request normal (uma correção de bug começa com um teste de regressão que falha) e recomece o checklist pelo passo 1. Mantenha o mesmo número de versão se nada foi publicado.
- As capturas de tela dos testes de clique em `test/e2e-out/` ajudam a ver onde falhou.

## Como voltar atrás

As versões anteriores continuam publicadas no GitHub Releases, então os usuários sempre podem voltar ao instalador anterior. O instalador mantém os dados do aplicativo ao desinstalar (`deleteAppDataOnUninstall: false`), então arquivos recentes, configurações e a assinatura salva sobrevivem a uma reinstalação. Quem volta à 1.0.2 os encontra como estavam na atualização, com os nomes antigos (veja "Dados no computador do usuário" em [ARCHITECTURE.pt-BR.md](ARCHITECTURE.pt-BR.md)); mudanças feitas depois da atualização ficam na versão mais nova, menos o que foi apagado, que continua apagado.

Para uma versão com problema:

1. No GitHub Releases, abra a versão boa anterior e marque-a como a mais recente (latest), para a versão com problema perder a marca "Latest".
2. Edite as notas da versão com problema dizendo o que está errado e com um link para a versão anterior, para os usuários saberem qual instalador usar.
3. Corrija o problema em um pull request e publique uma nova versão (normalmente a próxima versão de correção) com este checklist. Não reutilize nem mova uma tag já publicada.

## Ainda não automatizado

Estes itens estão na lista de ideias (rótulo `idea`, veja [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md)) e não fazem parte das publicações hoje:

- Assinatura de código do instalador. Sem ela, o Windows SmartScreen avisa os usuários na primeira execução.
- Atualizações automáticas (adicionariam uma conexão de rede, que a regra de funcionamento offline proíbe, então dependem primeiro de uma decisão do dono).
- Um fluxo automatizado de publicação a partir das tags de versão.
- Checksums publicados para o instalador.
