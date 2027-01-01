# Arquitetura do PapyrusPDF

> Read in English: [ARCHITECTURE.md](ARCHITECTURE.md)

Este guia explica como o PapyrusPDF é montado, para você encontrar onde uma mudança deve ser feita antes de fazê-la. Ele descreve o código que o acompanha, que pode ser mais novo do que a versão publicada. O que se sabe que falta está em "Lacunas conhecidas". Um pull request que muda o que este guia diz também o atualiza, nos dois idiomas.

Veja também: [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md) para instalação e regras, e [RELEASING.pt-BR.md](RELEASING.pt-BR.md) para publicação de versões.

## Visão geral

O PapyrusPDF é um único aplicativo desktop Electron (um pacote npm, um instalador), sem servidores e sem chamadas de rede. É um monólito em camadas com uma direção de chamada rígida:

renderer > ponte preload > processo principal > worker do motor > motor de PDF

- O **motor** (`src/engine`) não importa nada do Electron, do React nem de `src/main`.
- O **renderer** importa do motor apenas *tipos* (de `engine/types.ts` e `engine/core.ts`) e um auxiliar sem dependências (`engine/fontname.ts`).
- `src/shared` guarda o código que mais de um lado usa: as traduções (`i18n.ts`, com os dicionários em `i18n/pt.ts`, `en.ts` e `es.ts`), a matemática de layout de impressão (`print-types.ts`), as ações permitidas do motor (`engine-actions.ts`), as ações que invalidam assinaturas (`signature-policy.ts`), a gravação de células CSV (`csv.ts`), o gerador de senhas (`random-password.ts`), os nomes dos rascunhos de recuperação (`recovery-ids.ts`) e os nomes gravados por versões anteriores (`settings-migration.ts`). Das outras pastas, ele importa apenas *tipos* do motor (`engine-actions.ts`).

| Pasta | O que fica lá |
|---|---|
| `src/main/` | Processo principal do Electron: janela, handlers de IPC, arquivos, recentes, recuperação após falha, HTML/Markdown para PDF, impressão; o worker do motor; busca de fontes do Windows |
| `src/preload/` | A ponte exposta ao renderer como `window.papyrus` |
| `src/renderer/` | Interface React 19 |
| `src/engine/` | Motor de PDF sem interface, sobre MuPDF, ONNX Runtime, tesseract.js e node-forge |
| `src/shared/` | Traduções (pt, en, es), ações permitidas do motor, matemática de impressão e as outras regras que os lados compartilham |
| `models/ocr/` | Modelos PaddleOCR embarcados (veja o [NOTICE](../NOTICE)) |
| `build/` | Ícones, o gerador de ícones e a checagem que mantém o gancho de testes fora do build publicado |
| `test/` | Testes unitários e de integração com `node:test`, gerador de PDFs de exemplo, testes de clique (E2E) (`e2e.mjs` é o ponto de entrada; os cenários ficam em `test/e2e/`) |

Nenhum arquivo de código é muito grande: o limite é de cerca de 500 linhas, e o `test/file-size.test.ts` falha acima de 550 em `src/` e `test/` (os três dicionários de tradução são a única exceção).

O código fica em inglês: o `test/english-names.test.ts` falha com uma palavra em português em um comentário, título de teste ou nome de arquivo, e com o nome antigo do programa, "papiro", fora de uma lista curta de lugares em que uma versão anterior ainda precisa ser entendida. Os únicos textos em português e espanhol são os dicionários em `src/shared/i18n/` e dados de teste.

## Modelo de processos

```mermaid
flowchart LR
  subgraph Renderer["Renderer (React 19, contextIsolation)"]
    UI["Casca do renderer: Ribbon, Viewer, Sidebar, Dialogs"]
    ST["Estado do renderer: state.tsx"]
    API["Proxy do motor: api.ts"]
  end
  PRE["Ponte preload: window.papyrus"]
  subgraph Main["Processo principal (Electron)"]
    MP["IPC, diálogos, arquivos, impressão, recuperação"]
  end
  subgraph Worker["Thread do worker do motor"]
    EW["Um PdfEngine por aba"]
  end
  subgraph Engine["Biblioteca do motor de PDF: src/engine"]
    CORE["Fachada PdfEngine: core.ts"]
    HELP["OCR, assinaturas, fontes, auxiliares de recursos"]
  end
  UI --> ST
  ST --> API
  API --> PRE
  PRE -->|"ipcRenderer.invoke"| MP
  MP -->|"postMessage id, doc, caller, lang, method, args"| EW
  EW -->|"resultado ou evento"| MP
  MP -->|"webContents.send"| PRE
  EW --> CORE
  CORE --> HELP
```

Versão em texto do diagrama: a casca e o código de recursos do renderer trabalham por meio de um único estado React, que chama o proxy do motor em `api.ts`. O proxy passa pela ponte preload (`window.papyrus`) com `ipcRenderer.invoke` até o processo principal. O processo principal repassa as chamadas do motor para a thread do worker com `postMessage({id, doc, caller, lang, method, args})`. O worker mantém um `PdfEngine` por aba aberta e responde com um resultado ou um erro; ele também pode enviar eventos de progresso, que o processo principal repassa ao renderer com `webContents.send`. A fachada `PdfEngine` delega ao pipeline de OCR, às assinaturas digitais, aos serviços de fontes e aos auxiliares de recursos de documento.

As quatro partes em execução:

1. **Processo principal** (`src/main/`): o `index.ts` guarda a ordem de partida (pasta do perfil, trava de instância única e repasse do Explorer, thread do motor, handlers de IPC, janela); os arquivos que ele carrega não iniciam nada sozinhos. O resto é por assunto: o que as partes compartilham (`main-state.ts`), a janela sem moldura e a proteção contra fechar com alterações não salvas (`window.ts`), as chamadas à thread do motor (`engine-thread.ts`), diálogos, leitura e gravação de arquivos e idioma (`file-channels.ts`, com a checagem dos argumentos em `ipc-args.ts` e as mensagens dela em `file-call-check.ts`), recentes (`recents.ts`, `recents-store.ts`), recuperação após falha (`recovery-channels.ts`, `recovery-store.ts`), HTML/Markdown para PDF offline (`html-to-pdf.ts`, `markdown.ts`), impressão (`print.ts`, `print-layout.ts`), e impressoras e aplicativos padrão (`system-channels.ts`).
2. **Worker do motor** (`src/main/engine-worker.ts`, `src/main/engine-worker-ops.ts`): um worker `worker_threads` do Node que mantém `Map<docId, PdfEngine>`, um motor por aba, coordenado por um agendador de 4 faixas de prioridade (`worker-scheduler.ts`: `urgent` > `interactive` > `normal` > `background` com barreiras de escrita por documento e pausas cooperativas) e um cache LRU de renderização limitado a 64 MiB (`render-cache.ts`). Ele delega o OCR ONNX/Tesseract para um pool sob demanda de workers (`ocr-pool.ts`, `ocr-worker.ts`), trata recuperação de texto Type 3, grava exportações e rascunhos de recuperação direto em disco, executa o pipeline em lote (`batch-output.ts`) e usa o localizador de fontes do Windows (`system-fonts.ts`).
3. **Ponte preload** (`src/preload/index.ts`): `contextBridge.exposeInMainWorld("papyrus", api)` com wrappers tipados sobre `ipcRenderer.invoke`, `send` e `on`. O tipo dela, `PapyrusApi`, é declarado em `Window` no `src/renderer/src/env.d.ts`.
4. **Renderer** (`src/renderer`): uma interface React 19 de página única com divisão de código `React.lazy` para painéis e diálogos não iniciais (`App.tsx`). Todo o estado fica em um único contexto React (`state.tsx`), montado a partir dos hooks em `state/` (idioma, tema, preferências, abas, diálogos, ações de arquivo, impressão, busca e OCR por aba sem bloqueio, recuperação); os hooks rodam na ordem que seus efeitos exigem. `Viewer.tsx` e `sidebar/PagesPanel.tsx` virtualizam documentos grandes com um índice de layout de soma de prefixos `Float64Array` (`viewer/layout-index.ts`) e uma fila limitada de renderização (`viewer/render-queue.ts`). Os fluxos de comandos ficam em `features/`, um arquivo por grupo; a faixa de opções é o `Ribbon.tsx`, com uma tabela de comandos por aba em `ribbon/`; o painel lateral é o `Sidebar.tsx`, com um arquivo por painel em `sidebar/`. Uma página é o `PageView.tsx`, com a renderização, a seleção de texto, as ferramentas de ponteiro, o editor na página, os campos de formulário e a geometria em `page/`; o diálogo de impressão é o `PrintDialog.tsx`, com as opções e a prévia em `print/`. Os desenhos dos ícones ficam em `icons/`. Os estilos ficam em `styles/`, carregados pelo `main.tsx` na ordem da cascata; cada arquivo termina entre duas regras que não tinham linha em branco entre elas, para que a folha de estilos gerada não mudasse quando foram divididos.

Por que workers: o MuPDF (WASM) e o OCR usam muita CPU, então rodá-los no processo principal congelaria a janela. O worker do motor prioriza as renderizações da aba ativa sobre tarefas em segundo plano e delega a inferência do OCR para threads dedicadas `ocr-worker.ts` por meio do `ocr-pool.ts`, mantendo leitura, rolagem e troca de abas responsivas durante o OCR. Se o worker do motor falhar, os documentos abertos são recuperados pelos rascunhos de recuperação (o worker não é reiniciado; ideia R11 em [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md)).

## O motor de PDF

`src/engine` é uma biblioteca sem interface. Ela pode ser testada diretamente no Node (`node --test`).

| Parte | Arquivos | Responsabilidade |
|---|---|---|
| Porta de entrada do motor de PDF | `core.ts`, `context.ts`, `types.ts`, `engine-types.ts` | A fachada `PdfEngine` (ADR-001): um método curto para cada ação, que passa a chamada ao módulo do assunto. O `context.ts` é o estado interno que os assuntos compartilham; uma chamada de uma ação a outra passa de novo pelo motor, para que as ações que regravam o arquivo sejam acompanhadas. `types.ts` guarda todos os tipos de dados compartilhados com o renderer. |
| Assuntos | `topics/*.ts` | O que cada ação faz: documento e salvamento, proteção, otimização, renderização e texto, anotações e redação, anexos, camadas, links e sumário, páginas, formatos e rótulos de página, edição de texto e suas fontes, decoração (cabeçalho/rodapé, marca d'água, imagens), exportação e comparação, folhas de impressão, camada de texto do OCR, formulários e assinaturas. |
| Auxiliares compartilhados | `content.ts`, `encoding.ts`, `geometry.ts`, `save-options.ts` | Escrita do conteúdo da página, codificações de texto, geometria, opções de salvamento e o teste de salvamento incremental. |
| Pipeline de OCR | `ocr-node.ts`, `ocr-paddle.ts`, `ocr-prep.ts` | Escolhe o PaddleOCR (neural, ONNX) quando encontra `models/ocr`, senão o Tesseract; detecção, reconhecimento e orientação; limpeza da imagem e endireitamento. |
| Assinaturas digitais | `sign.ts`, `sign-verify.ts`, `sign-shared.ts` | Leitura de PKCS#12, assinatura PKCS#7 destacada SHA-256 com ajuste do ByteRange, verificação offline. |
| Serviços de texto e fontes | `fonts.ts`, `fontname.ts`, `type3.ts`, `type3-recovery.ts` | Interpretação de nomes de fontes, reaproveitamento das fontes embutidas via ToUnicode, reparo e recuperação de fontes Type 3. |
| Auxiliares de recursos de documento | `redact-patterns.ts`, `heading-outline.ts`, `comment-summary.ts`, `forms.ts`, `watermarks.ts`, `compare.ts`, `tables.ts`, `docx.ts` | Padrões de redação de dados pessoais, sumário automático, resumos de comentários, campos de formulário, detecção de marca d'água, comparação de documentos, exportação CSV e Word. |

Como uma edição funciona: toda ação que altera o conteúdo do documento aberto roda dentro de `op(name, fn)`, que envolve o journal do MuPDF (`beginOperation` / `endOperation`, ou `abandonOperation` em caso de erro), então cada edição é um passo de desfazer. Ela devolve um `DocInfo` novo (tamanhos de página, rótulos, sumário, `canUndo`, `canRedo`, `dirty`, `signed`, `saveMode`), sozinho ou junto com o resultado da própria ação; o renderer avança sua revisão e renderiza de novo as páginas visíveis. O desfazer também atravessa um salvamento: o motor guarda instantâneos dos bytes de antes de cada salvamento, em documentos de até 15 MB (`topics/save.ts`). Mostrar ou esconder uma camada não é uma edição: não tem passo de desfazer.

A edição de texto usa uma cadeia de fontes de reserva: a fonte embutida original, depois a fonte do Windows correspondente, depois uma fonte Base-14 e por fim fontes Unicode de reserva. Ela informa qual fonte usou.

Idioma (ADR-009): as mensagens do motor e o texto que ele escreve nos documentos (rótulo de cópia, selo de assinatura, resumos de comentários, separador de páginas do CSV, nomes dos tipos de redação, nomes padrão, datas) vêm das chaves `engine.*` dos dicionários em `src/shared/i18n/` (pt, en e es). O processo principal envia o idioma escolhido em toda mensagem; o worker o aplica ao motor da aba antes da chamada (um valor desconhecido vale como português), então uma troca de idioma vale já para a próxima ação nos documentos abertos. O texto já escrito em um documento não muda. Um `PdfEngine` criado sem idioma fica em português. Erros que vêm do próprio MuPDF, e erros que só um desenvolvedor pode causar, continuam em inglês.

## Contrato de IPC

O PapyrusPDF não tem API HTTP. Os contratos são internos ao processo:

**Renderer para o processo principal** (`ipcMain.handle`, por meio de `window.papyrus`). Erros lançados no processo principal chegam ao renderer como `Error invoking remote method '<channel>': Error: <message>`.

| Grupo | Canais |
|---|---|
| Motor | `engine` (id da aba, nome do método, argumentos, metadados opcionais de prioridade/cancelamento), `engine-cancel-key` |
| Arquivos e diálogos | `open-dialog`, `save-dialog`, `folder-dialog`, `allow-dropped-path`, `read-file`, `write-file` (atômico: arquivo temporário com fsync e renomeação com retentativa de trava), `check-writable`, `join-path`, `show-in-folder`, `open-external` (apenas `http(s)://` e `mailto:`) |
| Conversão e impressão | `convert-to-pdf`, `print`, `get-printers` |
| Recuperação após falha | `recovery-list`, `recovery-write-draft` (direto no worker, zero bytes de PDF no IPC), `recovery-adopt` (transferência atômica na restauração), `recovery-save`, `recovery-load`, `recovery-delete`, `recovery-clear` (só os rascunhos que recebe) |
| Recentes | `recent-list`, `recent-add`, `recent-page` (send), `recent-remove`, `recent-clear` |
| Janela e aplicativo | `state` (send), `set-fullscreen`, `win-minimize`, `win-maximize`, `win-close`, `win-is-maximized`, `take-pending-path`, `get-locale`, `set-lang`, `open-default-apps`, `is-e2e` |

**Processo principal para o renderer** (`webContents.send`): `open-path`, `win-maximized`, `fullscreen`, `progress`, `ocr-progress`.

**Mensagens entre o processo principal e o worker**:

| Direção | Formato | Significado |
|---|---|---|
| principal para worker | `{id, doc, caller, lang, method, args}` | chama `method` no motor da aba; `caller` é `renderer` ou `main`; `lang` é o idioma do aplicativo; `dispose` fecha o motor daquela aba |
| worker para principal | `{id, result}`, `{id, error}` ou `{id, refused}` | resposta; um resultado com pixels `rgba` transfere o buffer; `refused` é o código de uma chamada não permitida |
| worker para principal | `{event, data}` | evento de progresso, repassado ao renderer |

**Chamadas ao motor**: o canal `engine` alcança apenas os métodos do `PdfEngine` e as ações do worker listados em `src/shared/engine-actions.ts`; o `src/renderer/src/api.ts` é tipado a partir dessa lista e pergunta à pessoa antes de uma chamada que invalidaria assinaturas (veja "Fluxos principais"). As coordenadas ficam no espaço de página do MuPDF (pontos, origem no canto superior esquerdo, y para baixo).

## Fluxos principais

- **Abrir um PDF:** o renderer obtém os bytes por `open-dialog` ou `read-file` (ou arrastar e soltar, linha de comando, segunda instância, rascunho de recuperação) e chama `engine(tab, "open", bytes, name)`. O worker cria o `PdfEngine` da aba e devolve `DocInfo`; um arquivo criptografado pede a senha e chama `unlock`. O renderer registra o arquivo nos recentes e renderiza as páginas visíveis.
- **Editar texto e salvar:** com a ferramenta de editar texto, o `PageView` carrega o texto da página (`pageText`) e então `editText` roda como uma única operação desfazível que remove os glifos antigos, cobre fundos escaneados, escolhe as fontes e acrescenta o conteúdo novo. No Ctrl+S o renderer confere o caminho (`check-writable`), o motor serializa o documento (`save()`) e o processo principal grava os bytes de forma atômica. Depois o rascunho de recuperação é apagado. Um documento sem assinatura digital é regravado por inteiro (`garbage,compress,objstms`), reaberto, e guarda um instantâneo para desfazer.
- **Salvar um PDF assinado (ADR-006):** o motor acrescenta as mudanças depois dos bytes de onde o documento foi lido (salvamento incremental) e confere se a saída começa com esses bytes, então as assinaturas continuam válidas. O MuPDF deixa uma mudança fora do próximo salvamento incremental quando os bytes do documento já foram escritos para outra coisa (um rascunho, uma exportação), por isso o documento aberto de um arquivo assinado nunca é escrito: uma cópia dos seus bytes recebe os objetos que mudaram (`append-changes.ts`), é escrita, lida de volta e comparada com o documento. Se forem diferentes, nada é salvo e o próximo salvamento regrava o arquivo, depois do aviso. O `saveMode` do `DocInfo` diz como será o próximo salvamento: `normal` (sem assinatura), `incremental` ou `rewrite` (regravação). Ele é `rewrite` depois de uma ação que não pode ser acrescentada, quando o MuPDF precisou reparar o arquivo ao abrir e quando um acréscimo falhou; nesses casos, salvar invalida as assinaturas, então o renderer avisa antes (Continuar / Cancelar).
- **Ações que invalidam assinaturas:** `REWRITING_ACTIONS`, em `src/shared/signature-policy.ts`, é a única lista delas (excluir, reordenar, girar, recortar ou padronizar páginas, editar ou substituir texto, redação, achatar, remover marcas d'água, limpar metadados, comprimir, otimizar, proteger e desproteger). Em um documento assinado, o proxy em `api.ts` pergunta antes que qualquer uma delas rode (`rewrite-guard.ts`); Cancelar não muda nada. Comprimir e otimizar regravam só a cópia que devolvem. Uma ação nova que regrave o arquivo precisa entrar na lista.
- **Recuperação após falha (ADR-007):** a cada 45 segundos, a menos que o aplicativo esteja ocupado, toda aba modificada cujo `(gen, rev)` mudou ganha um rascunho, inclusive as que estão atrás, começando pela da frente (`autosave.ts`, `state/use-recovery.ts`), com proteção contra sobreposição de ciclos. O processo principal orquestra uma ação só do `main` no worker (`writeRecoveryDraft` -> `writeRecoveryDraftToFile` em `topics/save.ts`) que verifica arquivos assinados incrementais acima de 25 MB em O(1) sem alocar, confere o tamanho exato do buffer serializado antes de copiar ou gravar e grava direto em um arquivo temporário único com fsync antes da troca atômica (`recovery-store.ts`, `recovery-channels.ts`) — zero bytes de PDF trafegam no IPC do renderer. Abas acima de 25 MB ou com falha de gravação exibem um aviso controlado ao usuário, preservando qualquer rascunho utilizável anterior. O id do rascunho leva uma chave da sessão, `d_<sessão>_<aba>` (`recovery-ids.ts`), e um fechamento normal apaga só os rascunhos daquela sessão. Ao reiniciar, Restaurar abre cada rascunho como não salvo e transfere a posse em disco de forma atômica via `adoptDraft` (sem janela de duplicata nem de ausência); rascunhos que não puderam ser abertos continuam oferecidos (`restore-drafts.ts`).
- **Processamento em lote:** `batchProcess`, no worker, abre cada arquivo com um motor próprio, roda os passos escolhidos e grava o resultado exclusivamente via `writeBatchOutputExclusive` (`batch-output.ts`), retentando colisões `EEXIST` para nunca sobrescrever arquivos externos (`nome (processado).pdf`, `nome (processado 2).pdf`, no idioma do aplicativo). Quando edições em lote invalidam assinaturas digitais, os nomes dos arquivos afetados são relatados em `BatchResult.signedBroken`.
- **OCR:** `ocrPages` prepara as páginas no worker do motor e delega a detecção de orientação e o reconhecimento para um pool sob demanda de workers `ocr-worker.ts` (`ocr-pool.ts`, `ocr-paddle.ts`, `ocr-paddle-ops.ts`, `ocr-node.ts`) com descarregamento automático por inatividade. O OCR roda por aba sem bloquear as outras, aceita cancelamento no meio do trabalho (`cancelOcr`), marca documentos assinados para regravação (`signature-policy.ts`) e grava uma camada de texto invisível em uma única operação desfazível por página.
- **Imprimir:** o diálogo de impressão envia `PrintJobOptions` ao processo principal. Ele resolve a lista de páginas, pede ao worker que grave um arquivo SVG ou PNG por página em uma pasta temporária, monta um layout HTML (escala, pôster, várias por folha ou livreto), carrega-o em uma janela oculta, chama `webContents.print` e depois remove a janela e a pasta. O layout (`src/main/print-layout.ts`) tem um único papel para o trabalho todo, porque a chamada de impressão aceita um só tamanho e uma só orientação. Quando as páginas pedem papéis diferentes no modo escala ou pôster, esse papel comporta o maior deles e fica em pé (a menos que todas as páginas sejam paisagem); cada folha mantém o próprio layout, e uma folha da outra orientação é girada 90 graus no sentido horário sobre ele.
- **Assinar com certificado A1:** o usuário escolhe um `.pfx`; `inspectPfx` lê o certificado do signatário (e o renderer avisa se ele estiver fora do prazo de validade). `signDigital` serializa o documento; `sign.ts` adiciona o dicionário e o widget da assinatura, salva, ajusta o ByteRange e preenche uma assinatura PKCS#7 destacada SHA-256. O processo principal grava o arquivo e a aba reabre os bytes assinados. Um documento que já tem assinatura recebe a nova por acréscimo, então as anteriores continuam válidas; quando não é mais possível acrescentar, a pessoa é avisada antes de assinar.
- **Verificar assinaturas:** o renderer lê do disco o arquivo da aba e o motor confere esses bytes (`sign-verify.ts`), nunca uma cópia que ele acabou de gerar. Uma aba que ainda não tem arquivo é conferida com os bytes de onde foi aberta. Uma assinatura só vale quando o ByteRange dela não deixa de fora nada além do próprio Contents.

## Dados no computador do usuário

- **Configurações** no `localStorage` do renderer, chaves `papyrus.*` (idioma, tema, layout, modo de leitura, opções de OCR, a assinatura manuscrita salva, nome do carimbo).
- **Arquivos recentes** em `%APPDATA%/PapyrusPDF/recent-files.json` (12 itens com a última página).
- **Rascunhos de recuperação** em `%APPDATA%/PapyrusPDF/recovery/` (um PDF por rascunho e o `index.json`). Um fechamento normal apaga só os rascunhos daquela sessão.
- **Cache de OCR** em `%APPDATA%/PapyrusPDF/ocr-cache/` (cópias dos dados de idioma do Tesseract).
- Pastas temporárias `%TEMP%/papyrus-print-*` e `%TEMP%/papyrus-html2pdf-*`.

Nomes da versão 1.0.2 e anteriores (ADR-003): as configurações eram `papiro.*` e os arquivos recentes, `recentes.json`. O `src/shared/settings-migration.ts` tem a única tabela de nomes antigos e novos:

- Na partida, antes de qualquer leitura, cada configuração que tem o nome antigo e não tem o novo é copiada, uma vez (a configuração `papyrus.migrated` lista o que já foi copiado). O valor antigo fica, então quem volta à 1.0.2 o encontra. Enquanto a cópia não pode ser feita (armazenamento sem gravação), as leituras usam o nome antigo.
- O processo principal lê `recent-files.json`, e `recentes.json` só enquanto o arquivo novo não existe (`src/main/recents-store.ts`). Um `recentes.json` danificado vale como lista vazia e não é sobrescrito.
- O que a pessoa apaga continua apagado: apagar a assinatura salva também apaga a cópia antiga, e limpar os arquivos recentes ou remover um deles faz o mesmo no `recentes.json`.

Outros nomes antigos que continuam funcionando: a pasta de perfil `Papiro PDF` (copiada na primeira abertura), a variável `PAPIRO_OCR_MODELS` (lida depois de `PAPYRUS_OCR_MODELS`), sobras de impressão com nome `papiro-print-*` (limpas), marcas d'água com nome `PapiroGS` nos documentos (reconhecidas ao remover marca d'água) e os marcadores `{data}`, `{arquivo}` e `{tipo}` (ao lado de `{date}`, `{file}` e `{type}`). A identidade no Windows `local.papiro.pdf` e o nome do pacote `papiro-pdf` não mudam.

Esses nomes ficam gravados nos computadores dos usuários. Renomear qualquer um deles exige manter o nome antigo funcionando (regra do projeto em [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md)).

## Compilação e empacotamento

- **Empacotamento do código:** o `electron-vite` compila três alvos (main, preload, renderer) em `out/`; o worker é importado com `?nodeWorker`. As bibliotecas de execução (`mupdf`, `onnxruntime-node`, `tesseract.js` e `node-forge`) ficam fora do pacote e são carregadas do `node_modules` em tempo de execução.
- **Build de teste:** `npm run build:e2e` compila o mesmo código com `--mode e2e` em `out-test/`, e `npm run dist:e2e` o empacota, sem instalador, em `dist-test/`. Só esse build contém o gancho dos testes de clique (`src/main/test-hook.ts`), atrás da constante de compilação `__E2E_BUILD__`; o gancho executa o roteiro indicado por `PAPYRUS_E2E` (empacotado: só com `PAPYRUS_E2E_PACKAGED=1`; as variáveis antigas `PAPIRO_E2E` não o iniciam mais). `npm run dist` roda `build/check-no-test-hook.ts` em `out/` antes de empacotar e para se encontrar o gancho, com o nome novo ou o antigo.
- **Checagem de tipos:** `tsc --noEmit` com `strict` ligado; os testes executam os arquivos `.ts` diretamente pelo Node 24.
- **Instalador:** o `electron-builder` gera um instalador NSIS x64, `dist/PapyrusPDF-Setup-<versão>.exe`: por usuário, pasta de instalação ajustável, atalhos na Área de Trabalho e no Menu Iniciar, idiomas do instalador pt_BR, en_US e es_ES, associação com arquivos `.pdf` (papel Editor), dados do aplicativo mantidos ao desinstalar. O `asar` está desligado, e o pacote inclui `out/`, `models/ocr/` e o `node_modules` de execução.
- **Não configurado:** assinatura de código, publicador, atualizações automáticas (veja "Ideias para depois" em [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md)).

## Postura de segurança

Offline por projeto: o corretor ortográfico está desligado, os modelos são embarcados e não há canal de atualização. A janela de HTML/Markdown para PDF usa uma sessão em memória que cancela requisições `http`, `https`, `ws` e `wss` e roda com `javascript: false` e `sandbox: true`. A Content Security Policy do renderer é `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'`. A verificação de assinatura confere apenas a integridade: os bytes assinados e a assinatura feita com o certificado embutido. Ela mostra as datas do certificado, mas não as julga, não confere quem o emitiu e não faz consulta de revogação online.

O que protege o aplicativo:

- **Chamadas ao motor:** `src/shared/engine-actions.ts` é a única lista de ações permitidas (ADR-002), com checagem de argumentos incluindo limites superiores de escala/DPI e orçamentos de pixmap antes da alocação (`src/engine/render-limits.ts`). O worker confere toda chamada com `checkEngineCall`; o processo principal confere a origem do remetente (`isFromMainWindow`), a autorização de caminhos (`src/main/path-auth.ts`) e `checkEngineCall` no que o renderer pede, recusando ações só do `main`, como `printFiles` e `writeRecoveryDraft`. Chamadas recusadas recebem uma mensagem no idioma do usuário, sem argumentos nem conteúdo do documento. A redação permanente (`src/engine/topics/annotations.ts`) remove anotações, popups, links e widgets `/AcroForm` sobrepostos antes de `applyRedactions`.
- **Chamadas de arquivo e isolamento offline:** `src/main/ipc-args.ts` valida caminhos (unidade/UNC completos, sem NUL, sem dispositivos nem nomes reservados do Windows), bytes, pastas juntadas e URLs externas, em conjunto com `PathAuthorizer` (`src/main/path-auth.ts`) e `isFromMainWindow` (`src/main/window.ts`) nos canais de arquivo, recentes, recuperação, conversão e motor. As janelas ocultas de conversão HTML/Markdown e impressão rodam com `javascript: false`, lista estrita de URLs permitidas (`src/main/window-policy.ts`), CSP, bloqueio de navegação/webview/permissões e limite de concorrência. Tanto `npm run build` quanto `npm run dist` executam `build/check-no-test-hook.ts`.
- **Nenhum código de fora no aplicativo publicado:** o gancho dos testes de clique só existe no build de teste (veja "Compilação e empacotamento", ADR-004). O build publicado ignora `PAPYRUS_E2E`.
- **Janelas em sandbox:** todas as janelas rodam com `sandbox: true`, `contextIsolation: true` e `nodeIntegration: false` (ADR-005). Uma janela em sandbox só carrega um único preload em CommonJS; por isso o `electron.vite.config.ts` gera `out/preload/index.cjs`, e o preload não pode carregar nada além do `electron` em tempo de execução. O `test/window-security.test.ts` confere as configurações, e os testes de clique conferem que a janela em execução está no sandbox.
- **Senhas:** as senhas geradas vêm de `crypto.getRandomValues`: a senha de proprietário, criada quando nenhuma é informada (`src/shared/random-password.ts`), e a que o diálogo de proteção sugere (`src/renderer/src/password.ts`).
- **Exportações CSV:** `src/shared/csv.ts` grava todas as células. Uma célula que começa com `=`, `+`, `-`, `@`, tabulação ou retorno de carro (desconsiderando espaços) ganha um `'` na frente, para a planilha lê-la como texto. Um número simples com sinal, como `-12,50` ou `+3`, continua número, então as somas continuam funcionando.

## Lacunas conhecidas

O que se sabe que não funciona como deveria, ou que ainda não foi testado, no código como ele está. As ideias maiores (R11 a R16) estão em "Ideias para depois" em [CONTRIBUTING.pt-BR.md](../CONTRIBUTING.pt-BR.md). Um pull request que fecha uma lacuna remove a linha dela, nos dois idiomas.

### No aplicativo

| Área | Hoje | Onde |
|---|---|---|
| PDFs assinados e desfazer | Desfazer através de um salvamento de um PDF assinado volta a um instantâneo anterior, e o próximo salvamento acrescenta a ele, e não ao que está no disco | `src/engine/topics/save.ts` |
| PDFs assinados e desfazer | Depois de desfazer uma ação que regrava, o próximo salvamento ainda regrava o arquivo (com o aviso antes) | `src/engine/core.ts` |
| PDFs assinados | Um arquivo que foi regravado mantém as assinaturas inválidas e ainda conta como assinado, então os avisos continuam | `src/engine/sign-verify.ts` |
| Chamadas ao motor | Objetos são conferidos só nos campos nomeados, e `setOutline` aceita qualquer lista de objetos | `src/shared/engine-actions.ts` |
| Exportação CSV | A linha de página do próprio aplicativo vira `'--- Página 1 ---`, e um `-` sozinho vira `'-` | `src/shared/csv.ts` |
| Cabeçalho e rodapé | `$$` ou `$&` no nome do documento é lido como um padrão, e não como texto | `src/engine/topics/decorate.ts` |
| Cabeçalho e rodapé | A dica do diálogo mostra `{data}` e `{arquivo}` nos três idiomas, e não `{date}` e `{file}` | `src/shared/i18n/` |
| Idioma | Ainda em um só idioma: o rótulo da barra de Acesso Rápido para leitores de tela, os nomes de papel do diálogo de impressão, o nome de arquivo sugerido `_comentarios.pdf` e o idioma de revisão dos arquivos Word | `TitleBar.tsx`, `print-types.ts`, `PrintDialog.tsx`, `docx.ts` |

### Nos testes e na compilação

| Área | Hoje | Onde |
|---|---|---|
| Testes com cobertura | Às vezes travam nos testes de OCR com o computador ocupado; causa desconhecida | `test/ocr-neural.test.ts` |
| Testes de clique | Rodam só em português e recebem o mouse da pessoa quando ele passa sobre a janela | `test/e2e/` |
| Testes de clique | De vez em quando o editor de parágrafo não abre; causa desconhecida | `test/e2e/main-case.mjs` |
| Testes de clique | Lote, recuperação após falha, assinatura com certificado e Markdown para PDF não são testados com cliques | `test/e2e/` |
| Salvamento assinado | O caso de um acréscimo que falha só é testado com uma falha simulada, e não com uma falha real do MuPDF | `test/engine-language.test.ts` |
| Impressão | Nenhuma impressora real foi usada com um documento de páginas em orientações diferentes | `src/main/print-layout.ts` |
| Atualização a partir da 1.0.2 | Experimentada com um perfil real (tema e arquivos recentes vieram junto); a assinatura salva e as outras configurações foram conferidas só com os nomes e valores que a 1.0.2 grava | `test/settings-migration.test.ts` |
| Checagem do gancho de testes | Roda pelo `npm run build` e pelo `npm run dist`; um `electron-builder` rodado direto sem `npm run build` não passa por ela | `build/check-no-test-hook.ts` |
