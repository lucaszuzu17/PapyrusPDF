# Como contribuir com o PapyrusPDF

> Read in English: [CONTRIBUTING.md](CONTRIBUTING.md)

Obrigado por ajudar. O PapyrusPDF é um editor de PDF gratuito e 100% offline para Windows, feito com Electron, TypeScript, React e MuPDF. Este guia leva você de um clone limpo até um pull request aceito.

Documentos relacionados:

- [docs/ARCHITECTURE.pt-BR.md](docs/ARCHITECTURE.pt-BR.md): como o aplicativo é construído (processos, motor, contrato de IPC, fluxos principais).
- [docs/RELEASING.pt-BR.md](docs/RELEASING.pt-BR.md): o checklist de publicação de versão e como voltar atrás.
- [SECURITY.pt-BR.md](SECURITY.pt-BR.md): como relatar uma vulnerabilidade de forma privada.
- [CODE_OF_CONDUCT.pt-BR.md](CODE_OF_CONDUCT.pt-BR.md): como tratamos uns aos outros.

## Pré-requisitos

- Windows 10 ou 11, 64 bits. O aplicativo, o fallback de fontes do sistema, o instalador e os testes de clique são específicos do Windows.
- Node.js 24.2 ou mais recente (o npm vem junto). Os testes executam os arquivos `.ts` diretamente pela remoção de tipos embutida no Node, o que exige o Node 24.
- Git.
- Cerca de 1,2 GB livres em disco para o `node_modules` e conexão com a internet na primeira instalação. O próprio repositório traz cerca de 19 MB de modelos de OCR em `models/ocr/`.

## Instalar e executar o aplicativo

```bash
git clone https://github.com/lucaszuzu17/PapyrusPDF.git
cd PapyrusPDF
npm ci
npm test
npm run dev
```

- `npm ci` instala exatamente as versões do `package-lock.json` e depois baixa o executável do Electron (`postinstall`). Use `npm ci`, e não `npm install`, para que sua cópia corresponda ao lockfile e às verificações. Avisos sobre pacotes obsoletos, vulnerabilidades moderadas e o script de instalação do `onnxruntime-node` são esperados; não é preciso aprovar nem corrigir nada para o aplicativo e os testes funcionarem.
- `npm test` mostra que a instalação funciona: em um `main` recém-clonado, todos os testes passam.
- `npm run dev` inicia o Electron com o servidor de desenvolvimento do Vite e recarregamento automático. Ele usa a mesma pasta de perfil de um PapyrusPDF instalado (arquivos recentes e rascunhos de recuperação), e só um PapyrusPDF roda por vez: feche o instalado antes, ou a nova janela não abre.
- `npm start` compila os pacotes de produção e os executa (`electron-vite preview`), o que fica mais próximo do que o usuário recebe. Ele usa a mesma pasta de perfil, inclusive as configurações salvas.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Executa o aplicativo em desenvolvimento com recarregamento automático |
| `npm start` | Compila e executa os pacotes de produção |
| `npm run typecheck` | Checagem estrita de tipos do TypeScript (`tsc --noEmit`) |
| `npm run lint` | Verificação de estilo com o Biome; qualquer aviso faz falhar |
| `npm run format` | Formata o código com o Biome (os arquivos Markdown ficam como estão) |
| `npm run format:check` | Verifica a formatação sem alterar arquivos |
| `npm test` | Executa os testes unitários e de integração (`node:test`) |
| `npm run test:coverage` | Executa os mesmos testes com relatório de cobertura de linhas, como faz a verificação do pull request |
| `npm run build` | Compila os pacotes `main`, `preload` e `renderer` em `out/` |
| `npm run e2e` | Compila o build de teste e executa os testes de clique em janelas reais do Electron |
| `npm run fixtures` | Recria os PDFs de exemplo em `test/fixtures/` usados pelos testes de clique |
| `npm run build:e2e` | Compila o build de teste (o mesmo código mais o gancho dos testes de clique) em `out-test/`; `npm run e2e` faz isso por você |
| `npm run dist` | Gera o instalador NSIS Windows x64 em `dist/` |
| `npm run dist:e2e` | Empacota o build de teste, sem instalador, em `dist-test/`; nunca o publique |
| `npm run e2e:dist` | Executa os testes de clique no build de teste empacotado em `dist-test/win-unpacked` (rode `npm run dist:e2e` antes) |
| `npm run icon` | Regera os ícones vetoriais em `build/` |

## Antes de abrir um pull request

Execute estes comandos e confira se cada um passa:

1. `npm run typecheck`
2. `npm run lint` e `npm run format:check` (`npm run format` corrige a formatação)
3. `npm test`
4. `npm run build`
5. `npm run e2e` quando você alterou algo que o usuário usa clicando (a faixa de opções, diálogos, o visualizador, salvar ou imprimir)

No GitHub, a verificação do pull request (`.github/workflows/ci.yml`) roda `npm ci`, a checagem de tipos, a verificação de estilo, a de formatação, os testes com cobertura e a compilação, em Windows com Node 24. Uma falha em qualquer um deles impede a incorporação. O `npm audit` roda por último e só avisa.

### O que faz uma mudança falhar

Além dos testes do aplicativo, o `npm test` confere o próprio projeto:

- **Tamanho dos arquivos:** o `test/file-size.test.ts` falha quando um arquivo em `src/` ou `test/` passa de 550 linhas. Só os três dicionários de tradução são dispensados.
- **Nomes em inglês:** o `test/english-names.test.ts` falha com uma palavra em português em um comentário, título de teste ou nome de arquivo, e com o nome antigo do programa, "papiro", fora de uma lista curta de lugares permitidos.
- **Traduções:** o `test/i18n.test.ts` falha quando falta um texto em português, inglês ou espanhol. O `test/engine-language.test.ts` falha quando um erro do motor é escrito direto no código.
- **Ações do motor:** o `npm run typecheck` falha enquanto um método público do `PdfEngine` não está em nenhuma das duas listas de `src/shared/engine-actions.ts`, e o `test/engine-actions.test.ts` confere as chamadas do aplicativo com a lista.
- **Janelas e gancho de testes:** o `test/window-security.test.ts` e o `test/test-hook.test.ts` falham quando uma janela perde o sandbox ou quando o gancho dos testes de clique poderia chegar ao build publicado.
- **Nomes gravados:** o `test/settings-migration.test.ts` falha quando o que a versão 1.0.2 gravou deixa de ser lido.
- **Documentos:** `test/docs.test.ts` (veja "Documentação em dois idiomas").
- **Fluxos do GitHub e configurações de estilo:** `test/tooling.test.ts`.

O `package.json` lista os arquivos de teste um a um. Um arquivo de teste novo só roda depois que você o inclui em `test` e em `test:coverage`.

### Observações sobre os testes

- Para executar um único arquivo de teste, use `node --test test/i18n.test.ts` (qualquer nome de arquivo funciona).
- A suíte inteira leva cerca de dez segundos em um computador recente. Os testes do OCR neural (`test/ocr-neural.test.ts`) são os que mais usam CPU e levam uns quatro desses segundos.
- Os testes do motor carregam o `mupdf` e os modelos de OCR. Se aparecer `ERR_MODULE_NOT_FOUND: Cannot find package 'mupdf'`, as dependências não estão instaladas: execute `npm ci`.
- O `npm run test:coverage` já travou algumas vezes em `test/ocr-neural.test.ts` com o computador ocupado. A causa não é conhecida. Se nada acontecer por um minuto, aperte Ctrl+C, confira no Gerenciador de Tarefas se não sobrou nenhum `node.exe` dessa execução, feche o que ocupa o computador e rode de novo. No GitHub, o job para sozinho depois de 20 minutos: rode-o de novo por lá.

### Testes de clique

- `npm run e2e` abre janelas reais e envia a elas cliques e teclas. Não use o mouse nem o teclado enquanto ele roda e mantenha o ponteiro longe da janela de teste: um mouse que passa por cima dela se mistura aos gestos do próprio teste e pode fazer a execução falhar.
- Os cenários clicam em rótulos em português, então o `test/run-e2e.mjs` abre a janela de teste em português, qualquer que seja o idioma do Windows.
- Eles usam um perfil próprio, na pasta temporária, então suas configurações e seus arquivos recentes não são tocados.
- As capturas de tela ficam em `test/e2e-out/`. Para executar um único cenário: `npm run e2e -- --only=tabs` (cenários: `sample`, `form`, `scanned`, `features`, `tabs`).
- De vez em quando uma execução falha porque o editor de parágrafo não abre, até hoje sempre na primeira execução depois de compilar. A causa não é conhecida. Rode o cenário de novo; se falhar duas vezes, trate como uma falha real.
- No GitHub eles só rodam à mão (**Actions** > **E2E (manual)** > **Run workflow**) e não fazem parte da verificação do pull request. Eles ainda nunca rodaram lá.

## Branches, commits e pull requests

Usamos o GitHub Flow:

- Crie um branch de vida curta a partir de um `main` atualizado, com o nome `<tipo>/<assunto-curto>`, por exemplo `fix/batch-overwrite`, `docs/contributing`, `ci/pr-checks`.
- Nada é enviado direto para o `main`. Toda mudança chega ao `main` por um pull request.
- Escreva as mensagens de commit e o título do pull request no formato Conventional Commits, em inglês: `feat(ui): ...`, `fix(engine): ...`, `docs(readme): ...`, `test: ...`, `chore: ...`.
- Um pull request só é incorporado quando todas as verificações automáticas estão verdes. Usamos squash-merge: cada pull request vira um único commit no `main`, e o título dele vira o título do commit.
- Mantenha cada pull request em um único assunto. Uma passada de formatação, por exemplo, vai em um pull request próprio, sem nenhuma outra mudança.
- Preencha o checklist do modelo de pull request.

## Testes esperados

- **Correção de bug:** primeiro escreva um teste de regressão que falha no código atual, depois corrija o código e rode o teste até ele passar. Diga no pull request que o teste falhava antes da correção.
- **Qualquer outra mudança:** faça a mudança, depois escreva os testes dela e rode-os junto com toda a suíte existente.
- Comportamento novo sempre vem com testes próprios. Todos os testes existentes continuam passando.
- Cada novo arquivo de teste cobre o caminho feliz e pelo menos dois casos de erro ou de limite. Um teste precisa ser capaz de falhar: nada de teste que passa seja qual for o código.
- Títulos de teste, mensagens de asserção e nomes de arquivos de teste ficam em inglês.

## Estilo de código

- O modo `strict` do TypeScript continua ligado e `npm run typecheck` passa. Nenhum `any` explícito novo.
- Indentação de 2 espaços, aspas duplas, ponto e vírgula, vírgulas finais, fim de linha LF, linhas de até 120 caracteres. O Biome formata o código assim e confere o estilo; as configurações dele ficam em `biome.jsonc`, e o `.editorconfig` dá aos editores a mesma indentação e o mesmo fim de linha.
- Todo comentário `biome-ignore` diz o motivo.
- Identificadores, comentários e JSDoc ficam em inglês.
- Toda mensagem que o usuário pode ver passa pelos dicionários em `src/shared/i18n/` (`pt.ts`, `en.ts` e `es.ts`), em português, inglês e espanhol. Uma mensagem para o usuário escrita direto no código é um bug.
- camelCase para funções e variáveis, PascalCase para componentes React e tipos. Arquivos de componentes React são `PascalCase.tsx`; os demais módulos são `kebab-case.ts`.
- Imports ESM relativos com extensões `.ts` / `.tsx` explícitas; sem aliases de caminho e sem arquivos barrel.
- Um arquivo de código com mais de cerca de 500 linhas é grande demais: divida-o em módulos menores com nomes claros.

## Regras do projeto

Estas regras valem para toda mudança:

- **Somente offline.** Nunca adicione conexão de rede ou telemetria ao aplicativo. O PapyrusPDF continua 100% offline.
- **Testes verdes.** Mantenha todos os testes existentes passando e adicione testes para comportamento novo.
- **Nunca quebrar dados salvos.** Nunca renomeie uma configuração salva, um arquivo ou um marcador digitado pelo usuário sem manter o nome antigo funcionando, para que nenhum usuário perca dados.

## Documentação em dois idiomas

Os documentos para quem contribui existem em inglês (a versão principal) e em português do Brasil (`*.pt-BR.md`). Cada um aponta para a sua tradução. Ao alterar um documento em inglês, atualize a versão em português no mesmo pull request, mantendo as mesmas seções na mesma ordem. O README tem os dois idiomas no mesmo arquivo.

O `test/docs.test.ts` verifica se:

- as duas versões existem, apontam uma para a outra e têm o mesmo número de seções e de subseções;
- todo comando `npm run` citado nos documentos existe no `package.json`, todo script que um contribuidor executa está na tabela acima, e os dois idiomas têm a mesma tabela;
- todo arquivo de código, arquivo de teste e pasta citados nos documentos existem. Textos entre sinais de menor e maior e padrões com `*` ficam de fora, e o teste lista os poucos nomes que são exemplos.

## Ideias para depois

As ideias que não fazem parte do trabalho atual ficam como issues do GitHub com o rótulo `idea`: [ideias abertas](https://github.com/lucaszuzu17/PapyrusPDF/issues?q=is%3Aissue+label%3Aidea). Para sugerir uma, abra uma issue com o modelo "Feature idea".

A lista começa com estes itens:

- **R11** Reiniciar o worker do motor depois de uma falha; hoje uma falha do worker encerra o motor de todas as abas.
- **R12** Verificar a assinatura de PDFs protegidos por senha, em que o espaço reservado da assinatura pode ficar criptografado.
- **R13** Escolher o certificado do signatário na verificação pelo emissor e número de série, e não pelo nome comum.
- **R14** Mapear corretamente as ocorrências de padrões de texto para os caracteres quando um caractere ocupa mais de uma unidade UTF-16 (afeta os retângulos de redação).
- **R15** Guardar os modelos de OCR com Git LFS ou marcar `*.onnx` como binário no `.gitattributes`.
- **R16** Instalador sem assinatura e sem canal de atualização (veja os próximos itens).
- Assinatura de código do instalador.
- Atualizações automáticas. Isso adicionaria uma conexão de rede, que a regra de funcionamento offline proíbe, então depende primeiro de uma decisão do dono do projeto.
- Um fluxo automatizado de publicação a partir das tags de versão.
- Checksums publicados para o instalador.

R11 a R16 vêm da revisão de engenharia do código. Problemas menores, conhecidos hoje, estão em "Lacunas conhecidas" em [docs/ARCHITECTURE.pt-BR.md](docs/ARCHITECTURE.pt-BR.md).

## Configurações do mantenedor

Estas configurações ficam no repositório do GitHub e só o dono pode alterá-las. Este guia as descreve; nenhuma mudança automática mexe nelas.

**Proteger o `main`:**

1. Abra o repositório no GitHub, depois **Settings** > **Branches** (ou **Settings** > **Rules** > **Rulesets**) e adicione uma regra para o branch `main`.
2. Ative **Require a pull request before merging**, com **Required approvals** em 0. O dono trabalha sozinho e o GitHub não permite aprovar o próprio pull request.
3. Ative **Require status checks to pass before merging** e selecione **Check (Windows, Node 24)**, o job da verificação do pull request (ele aparece na lista depois de rodar uma vez no GitHub).
4. Salve a regra.

**Incorporação:** em **Settings** > **General** > **Pull Requests**, mantenha **Allow squash merging** ligado e desligue os outros métodos, para o `main` continuar linear.

**Segurança:** em **Settings** > **Code security**, ative **Private vulnerability reporting** (usado pelo [SECURITY.pt-BR.md](SECURITY.pt-BR.md)) e **Dependabot alerts**.

**Lista de ideias:** crie o rótulo `idea` (**Issues** > **Labels** > **New label**) e abra uma issue `idea` para cada item de "Ideias para depois".
