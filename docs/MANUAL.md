# Manual Oficial do Usuário — Captura & Upscale Studio

**Versão:** 1.0.0  
**Plataforma:** Windows 10 / Windows 11 (64 bits)  
**Autor:** Márcio Guimarães  
**Direitos Autorais:** © 2026 Márcio Guimarães. Todos os direitos reservados.

---

## Sumário

1. [Apresentação e Arquitetura 100% Offline](#1-apresentação-e-arquitetura-100-offline)
2. [Instalação, Janela Inicial e Gestão de Projetos](#2-instalação-janela-inicial-e-gestão-de-projetos)
3. [Conhecendo a Interface, Bandeja e Barra Responsiva](#3-conhecendo-a-interface-bandeja-e-barra-responsiva)
4. [Modos de Captura Multi-Monitor e Auto-Detecção de Bordas](#4-modos-de-captura-multi-monitor-e-auto-detecção-de-bordas)
5. [Captura por Rolagem Inteligente e Sequência Automática](#5-captura-por-rolagem-inteligente-e-sequência-automática)
6. [Importação Nativa de PDFs e Modo Mesa de Luz (Grade)](#6-importação-nativa-de-pdfs-e-modo-mesa-de-luz-grade)
7. [Anotações Vetoriais Estilo Snagit](#7-anotações-vetoriais-estilo-snagit)
8. [Ferramenta de Recorte (Crop) Individual e em Lote](#8-ferramenta-de-recorte-crop-individual-e-em-lote)
9. [Upscaling por IA (GPU Vulkan / CPU) e Limpeza Scanner Pré-OCR](#9-upscaling-por-ia-gpu-vulkan--cpu-e-limpeza-scanner-pré-ocr)
10. [Exportação PDF, Numeração Configurável, JPX e OCR Multilíngue](#10-exportação-pdf-numeração-configurável-jpx-e-ocr-multilíngue)
11. [Personalização Visual e Referência Geral de Atalhos](#11-personalização-visual-e-referência-geral-de-atalhos)
12. [Solução de Problemas, Motores Embarcados e Direitos Autorais](#12-solução-de-problemas-motores-embarcados-e-direitos-autorais)

---

## 1. Apresentação e Arquitetura 100% Offline

O **Captura & Upscale Studio** é um estúdio desktop completo para Windows idealizado por **Márcio Guimarães** para capturar, tratar, anotar, ampliar por Inteligência Artificial e converter páginas de livros, apostilas, artigos científicos, slides e documentos extensos em arquivos **PDF uniformes e 100% pesquisáveis por OCR** — operando **inteiramente offline no seu computador**, sem depender de servidores externos ou assinaturas em nuvem.

Todos os motores nativos de alto desempenho já acompanham o aplicativo prontos para uso:
- **Real-ESRGAN (`ncnn-vulkan`)** para super-resolução neural acelerada por placa de vídeo (`NVIDIA`, `AMD` e `Intel Arc/Iris`).
- **Pipeline C++ `libvips` (`Lanczos3` + *Contrast-Adaptive Sharpening*)** para processamento instantâneo em notebooks sem GPU dedicada.
- **PDFium** para importação e rasterização cristalina de documentos PDF existentes.
- **Tesseract OCR 5** com dicionários neurais treinados em **Português (`por`)**, **Inglês (`eng`)** e **Espanhol (`spa`)**.
- **OpenJPEG 2.5** para exportação arquivística no formato **JPEG 2000 (`.jpx`)**.

---

## 2. Instalação, Janela Inicial e Gestão de Projetos

### Opções de Instalação no Windows (64 bits)
- **Instalador Completo (`CapturaUpscaleStudio Setup 1.0.0.exe`):** permite escolher o diretório de instalação e cria atalhos automaticamente na Área de Trabalho e no Menu Iniciar.
- **Versão Portátil (`CapturaUpscaleStudio 1.0.0.exe`):** executável único autônomo; basta dar duplo clique para usar a partir de qualquer pasta ou unidade externa, sem instalação.

### Fluxo por Projetos vs. Captura Rápida
Ao abrir o aplicativo, a **Janela Inicial** apresenta todas as formas de iniciar seu trabalho:

![Janela Inicial e Projetos Recentes](screenshots/01-boas-vindas-projetos.png)  
*Figura 1 — Janela Inicial com criação de projeto, lista de Projetos Recentes em 1 clique, ações de captura rápida / importação de PDF e controle de exibição na abertura.*

1. **Criar Novo Projeto (`Novo Projeto`):**
   - Informe o **Nome do Projeto** (que dará nome à pasta) e escolha a **Localização da Pasta** no seu computador.
   - **Salvamento Automático Transparente:** não existe botão *"Salvar Projeto"* porque todas as imagens capturadas, reordenadas, recortadas, anotadas ou melhoradas são gravadas e atualizadas automaticamente dentro da pasta do projeto com numeração sequencial limpa (`001_...png`, `002_...png`, `003_...png`).
2. **Abrir Pasta de Projeto e Projetos Recentes (1 Clique):**
   - **Abrir Pasta** carrega instantaneamente todas as imagens de uma pasta existente.
   - Os últimos **8 projetos** utilizados ficam memorizados tanto na **Janela Inicial** quanto no botão **`Recentes ▾`** da barra superior, permitindo alternar de um livro para outro com apenas 1 clique.
3. **Captura Rápida e Preferência de Abertura:**
   - Para capturas avulsas sem vínculo com pasta de projeto, utilize diretamente **Capturar Tela**, **Auto-detectar Página**, **Importar PDF** ou **Importar Imagens** (ou feche o crachá do projeto ativo clicando no `×` ao lado do nome do projeto no topo).
   - Caso prefira iniciar o aplicativo direto no editor sem a janela de boas-vindas, marque **"Não mostrar esta janela inicial ao abrir o aplicativo"** (você pode reativá-la a qualquer momento no menu de **Paleta / Aparência** no canto superior direito).
   - Ao limpar todas as imagens da bandeja (**Limpar**), o aplicativo permanece no palco do editor pronto para novas capturas, sem retornar à tela inicial.

---

## 3. Conhecendo a Interface, Bandeja e Barra Responsiva

O ambiente principal divide-se em quatro áreas integradas:

1. **Barra de Ferramentas Superior:** reúne captura, projetos, importação, modo Mesa de Luz, ferramentas de anotação estilo Snagit, recorte, comparador Antes/Depois, rotação, limpeza Scanner, extração rápida de texto OCR, Desfazer/Refazer, cópia rápida, temas e exportação.
2. **Palco Central de Visualização:** exibe a página ativa com zoom dinâmico (`Ajustar` até `200%`), **setas flutuantes laterais (`◀` e `▶`)** e suporte às teclas `PgUp`, `PgDn`, `←` e `→`.
3. **Painel Lateral Direito (4 Abas):** organiza os controles detalhados em **Captura**, **Recorte**, **Upscale** e **PDF/OCR** (pode ser recolhido na barra de status para ampliar a área útil).
4. **Bandeja Inferior Redimensionável, Inserção Sequencial e Salto Direto de Posição:**
   - Arraste a borda superior da bandeja para aumentar ou reduzir a altura das miniaturas conforme sua preferência (duplo clique na alça restaura a altura padrão de `118 px`, que também é restabelecida automaticamente a cada abertura do programa).
   - **Inserção sequencial a partir da miniatura selecionada:** ao clicar em qualquer miniatura (ex.: página `#120`), a próxima captura — e todas as seguintes em sequência — são inseridas imediatamente após ela (`#121`, `#122`, `#123`...), deslocando a bandeja suavemente para acompanhar a captura atual. Quando a última miniatura está selecionada, as novas capturas continuam normalmente ao final.
   - **Mover digitando o número da posição (`< [N] >`):** entre as setas de movimentação (`<` e `>`) de cada miniatura (tanto na bandeja inferior quanto na Mesa de Luz), digite diretamente o número da posição desejada (ex.: `12`) e pressione `Enter` para reposicionar páginas instantaneamente em projetos com centenas de capturas.

![Visão Geral do Editor e Aba Captura](screenshots/02-editor-captura.png)  
*Figura 2 — Estúdio principal exibindo página acadêmica no palco central, setas laterais de navegação, bandeja inferior com miniaturas identificadas por selos e aba lateral de Captura.*

### Barra Superior Responsiva e Menu Suspenso `+N ▾ Mais`
Quando você estreita a janela do aplicativo — por exemplo, ao posicioná-la em meia tela ao lado de um navegador/leitor de PDF ou ao utilizá-la em um **monitor vertical (`1080 × 1920`)** — nenhuma ferramenta desaparece:
- Os botões laterais compactam automaticamente seus rótulos para ícones com *tooltip*.
- Um medidor em tempo real agrupa as ferramentas centrais excedentes dentro do botão **`+N ▾ Mais`** (seta para baixo), abrindo um painel organizado em grade com acesso imediato a todas as funções:

![Barra Superior Responsiva com Menu Mais](screenshots/09-barra-responsiva-menu-mais.png)  
*Figura 3 — Janela estreitada demonstrando a compactação responsiva da barra superior e o painel suspenso "+N ▾ Mais" aberto.*

---

## 4. Modos de Captura Multi-Monitor e Auto-Detecção de Bordas

O sistema de captura fotografa simultaneamente **todos os monitores conectados** na resolução física real (`1:1`), permitindo abrir o aplicativo em um monitor e movimentar o cursor livremente para capturar páginas em qualquer outro monitor (horizontal ou vertical).

Na aba **Captura**, selecione uma das sub-abas:

### 4.1 Área Livre
- Ao clicar na sub-aba **Área Livre** (ou pressionar o atalho `F9`), a seleção inicia imediatamente. Basta clicar e arrastar o retângulo sobre a região desejada.

### 4.2 Tamanho Padrão (`A4`, `A5`, `Carta`, `Ofício`, `B5`, `16:9`, `4:3`)
- Cria um quadro com a proporção física exata da folha escolhida, em orientação **Retrato** ou **Paisagem**, com escala inicial ajustável.
- **Travar Posição (Captura em Série):** ative a opção (ou pressione `Espaço` durante o posicionamento) para fixar as coordenadas `(X, Y)` na tela. Como todas as capturas terão exatamente as mesmas dimensões, o PDF final terá páginas `100%` uniformes.

### 4.3 Tamanho Fixo Personalizado (`px`) e Auto-Detecção em 2 Cliques
Permite digitar `Largura` e `Altura` exatas em pixels, **Medir Área Arrastando na Tela** ou utilizar o detector inteligente de páginas:

- **Como usar `Auto-detectar Bordas da Página`:**
  1. Clique em **Auto-detectar Bordas da Página** e dê o **1º clique** no centro da página do livro/documento exibido no seu monitor.
  2. O aplicativo identifica e desenha um **contorno verde permanente** ao redor da borda mais externa da página.
  3. Se desejar ajustar o nível de borda detectado, **gire a roda do mouse**:
     - **Rolar para frente:** expande a seleção para bordas/molduras mais externas.
     - **Rolar para trás:** reduz a seleção para quadros ou colunas mais internas.
  4. Dê o **2º clique**: a dimensão `(Largura × Altura)` é preenchida automaticamente, a primeira página já é capturada e a posição fica **travada** para que você capture o restante do capítulo apenas virando a página e pressionando `F9`!

---

## 5. Captura por Rolagem Inteligente e Sequência Automática

### 5.1 Captura por Rolagem (`Rolagem`)
Ideal para artigos extensos, páginas web longas, capítulos contínuos e documentos verticais que ultrapassam a altura do monitor:

1. Na sub-aba **Rolagem**, escolha como deseja fatiar o conteúdo capturado:
   - **Páginas Padrão (`A4`, `A5`, `Carta`, `Ofício`...)** com margem configurável em milímetros (`mm`) e cor da margem (*Fundo da Página* ou *Margem Branca*).
   - **Páginas de Tamanho Personalizado (`px`)**.
   - **Imagem Contínua Única** (sem dividir).
2. Clique em **Selecionar Área e Iniciar Rolagem** e desenhe o retângulo sobre a área de leitura.
3. O aplicativo rola o documento automaticamente — aguardando a estabilização completa de animações de *smooth scroll* e calibrando o passo para manter ~60% de sobreposição verificada (com recuo automático caso algum leitor salte além da janela) — até atingir o final da página ou até você pressionar **`ESC`**.

![Captura por Rolagem e Proteção de Quadros](screenshots/03-captura-rolagem-sequencia.png)  
*Figura 4 — Captura por Rolagem configurada para divisão em Folha A4 com proteção inteligente de linhas, figuras, quadros pontilhados e tabelas.*

> **Proteção de Linhas, Figuras, Quadros e Tabelas + Redução Automática:**  
> Com a caixa **"Proteger linhas, figuras, quadros e tabelas"** marcada:
> - **Nenhuma linha de texto** é cortada horizontalmente entre duas páginas.
> - **Figuras, fluxogramas, quadros com moldura sólida, tracejada ou pontilhada com cantos arredondados** (como caixas *"PARA SABER MAIS..."*) e **tabelas acadêmicas sem bordas laterais (ABNT/APA)** — juntamente com seus títulos acima e legendas/fontes abaixo — são mantidos inteiros: se um bloco atravessaria o final da folha, a página encerra no espaço branco acima dele e leva o bloco completo para a página seguinte.
> - **Redução proporcional automática:** quando uma figura, diagrama ou quadro pontilhado de texto é **mais alto que uma folha inteira** (até `3×` a altura útil do A4), o aplicativo mantém o bloco íntegro e o **reduz proporcionalmente (`Lanczos3`, centralizado horizontalmente)** para caber inteiro em uma única página A4, retomando a escala normal `100%` nos parágrafos seguintes.

### 5.2 Captura Automática em Sequência (`Sequência Auto`)
Permite capturar livros e slides automaticamente sem precisar pressionar o atalho a cada página:
- **Por Tempo (`s`):** dispara uma captura a cada `N` segundos (ex.: a cada `5s`), com opção de ignorar a captura caso a tela não tenha mudado.
- **Por Mudança de Página:** monitora continuamente a região travada; assim que detecta que você virou a página (ou avançou o slide), aguarda o tempo de estabilização pré-configurado (ex.: `1,2s` para nitidez total da renderização) e captura automaticamente! Pressione `ESC` a qualquer momento para encerrar.

---

## 6. Importação Nativa de PDFs e Modo Mesa de Luz (Grade)

### Importando PDFs Existentes para Reprocessamento
Clique em **Importar PDF** na barra superior (ou arraste um `.pdf` para a janela) para abrir todas as páginas de um PDF existente na bandeja usando o motor nativo **PDFium**. Esse fluxo é ideal para recuperar PDFs escaneados antigos ou com margens tortas: importe o PDF → aplique **Recorte em Lote** → aplique **Limpeza Scanner + Upscaling IA** → reexporte um novo `_ocr.pdf` limpo, numerado e pesquisável.

### Modo Mesa de Luz (Visualização em Grade)
Para livros e apostilas com dezenas ou centenas de páginas, clique em **Mesa de Luz** (no topo ou na barra de status inferior):

![Modo Mesa de Luz em Grade](screenshots/04-mesa-de-luz.png)  
*Figura 5 — Modo Mesa de Luz com controle de tamanho dos cartões (Compacto, Médio, Grande), seleção múltipla, reordenação por arraste e ações rápidas em lote.*

- Selecione páginas individuais, intervalos (`Shift + Clique`), páginas alternadas (`Ctrl + Clique`) ou clique em **Todas** / **Inverter**.
- **Inserção sequencial no meio do projeto:** clique na página após a qual deseja inserir páginas faltantes e inicie a captura (`F9`, rolagem, sequência ou colagem `Ctrl + V`) — as novas páginas entrarão exatamente a partir desse ponto.
- Execute **rotação (`-90°` / `+90°`)**, **Limpeza de Fundo (Scanner)** ou **Exclusão** em lote sobre todas as selecionadas.
- **Reordenação rápida em grandes volumes:** **arraste e solte** os cartões na grade, use as setas `<` e `>`, ou **digite diretamente o número da nova posição** na caixa localizada entre as setas `< [N] >` de qualquer miniatura e pressione `Enter`. Dê **duplo clique** em um cartão para abri-lo imediatamente na visualização de página única.

---

## 7. Anotações Vetoriais Estilo Snagit

Na barra superior central, você dispõe de ferramentas completas de marcação visual que permanecem editáveis e são gravadas na resolução máxima da página:

| Ferramenta | Recursos na Barra Contextual |
| :--- | :--- |
| **Mover** | Move a página com zoom ampliado ou seleciona, arrasta, redimensiona e exclui (`Delete`) anotações existentes. |
| **Seta** | Setas direcionais com escolha livre de cor e espessura (*Fina*, *Média*, *Grossa*). |
| **Texto** | Caixas de texto nítidas em 4 tamanhos (`P`, `M`, `G`, `GG`) com opção de caixa de fundo contrastante. Duplo clique edita o texto. |
| **Anotação** | Quatro estilos: **Marca-texto** translúcido, **Retângulo**, **Elipse** e **Balão (Nota / Callout)** com texto interno. |
| **Carimbo** | Numeração sequencial automática (**`1, 2, 3...`**) a cada clique na página, além dos ícones `✓`, `✗`, `★`, `!`, `?` e `❤`. |

![Anotações Vetoriais Estilo Snagit](screenshots/05-anotacoes-snagit.png)  
*Figura 6 — Exemplo de página anotada com Marca-texto, Retângulo, Seta, Balão explicativo e Carimbos numerados.*

---

## 8. Ferramenta de Recorte (Crop) Individual e em Lote

Clique em **Recortar** na barra superior (ou abra a aba **Recorte**):

1. Digite os valores exatos de **Largura (`px`)** e **Altura (`px`)** (e opcionalmente `X` e `Y`) ou utilize os botões rápidos **Centralizar**, **Página Inteira**, **A4**, **A5** e **Carta**.
2. Marque **Travar Largura × Altura (apenas mover)** quando quiser deslizar um quadro de tamanho fixo sobre a página sem alterar suas medidas.
3. Aplique em **Recortar Página Atual**, **Aplicar nas Selecionadas** ou **Aplicar em TODAS as Páginas** para padronizar um livro inteiro em segundos. Tudo conta com histórico de **Desfazer (`Ctrl + Z`)** e **Refazer (`Ctrl + Y`)**.

![Ferramenta de Recorte em Lote](screenshots/06-recorte-lote.png)  
*Figura 7 — Quadro de recorte móvel com entrada numérica de pixels e aplicação individual ou em lote.*

---

## 9. Upscaling por IA (GPU Vulkan / CPU) e Limpeza Scanner Pré-OCR

Na aba **Upscale**, você melhora a definição de capturas de tela e limpa fundos de páginas antes de gerar o PDF:

### 9.1 Super-Resolução (`1x`, `2x`, `3x`, `4x`)
- **Motor Automático (Recomendado):** detecta sua GPU (ex.: *NVIDIA GeForce RTX*) e executa a rede neural **Real-ESRGAN via Vulkan**; em notebooks sem suporte Vulkan, utiliza automaticamente o motor rápido de CPU (`libvips` Lanczos3 + *Contrast-Adaptive Sharpening*).
- **Perfis Otimizados:**
  - **Texto, Apostilas & Interface:** preserva curvas tipográficas, tabelas e diagramas com bordas ultra-limpas sem deformar caracteres.
  - **Misto (Texto + Fotos / Mapas):** equilibra nitidez textual e reconstrução de ilustrações.
  - **Fotografia & Arte:** super-resolução fotográfica completa.
- **Comparador Deslizante Antes / Depois:** após aplicar o Upscaling, arraste a barra divisória vertical no palco central para comparar pixel a pixel o original à esquerda e a imagem ampliada à direita.

### 9.2 Limpeza de Página / Efeito Scanner (Pré-OCR)
Converte fundos levemente cinzas, amarelados, sépia (ex.: modo leitura/Kindle) ou com sombras suaves em **branco puro (`#FFFFFF`)** e aprofunda o contraste da tinta das letras:
- **Manter Cores:** clareia o papel para branco puro mantendo gráficos, títulos coloridos, fotos e grifos intactos.
- **Preto & Branco:** converte toda a página para escala de cinza documental de alto contraste.
- Pode ser aplicado em 1 clique pelo botão **Scanner** no topo, em lote no cartão **Limpeza de Página (Scanner)** ou automaticamente marcando **"Clarear fundo junto ao Upscaling"**.

![Comparador Antes e Depois de Upscaling e Limpeza Scanner](screenshots/07-upscale-scanner.png)  
*Figura 8 — Comparador Antes / Depois exibindo à esquerda a captura original acinzentada e à direita o resultado ampliado com fundo branco puro.*

---

## 10. Exportação PDF, Numeração Configurável, JPX e OCR Multilíngue

Na aba **PDF/OCR**, configure e gere seus arquivos finais:

1. **Formato de Saída:**
   - **PDF Único:** reúne todas as páginas na ordem da bandeja em um único documento uniforme de 300 DPI.
   - **PDFs Individuais:** gera um arquivo `.pdf` separado para cada página na pasta escolhida.
   - **Imagens (`PNG`, `JPG` ou `JPX`):** exporta imagens individuais em alta definição, incluindo **JPEG 2000 (`.jpx`)** via OpenJPEG.
2. **Padronização das Páginas:** mantenha a proporção uniforme pela mediana das capturas (reduzindo automaticamente figuras gigantes avulsas para caberem na folha) ou padronize em **Folha A4**, **A5**, **Carta** ou **Ofício** com margem branca em milímetros (`mm`).
3. **Inserir Número de Página Configurável:**
   - **Numerar a partir de:** defina qualquer número inicial (por exemplo, `47` para continuar a paginação exata de um capítulo de livro → `47, 48, 49...`).
   - **6 Posições na Folha:** *Inferior Centralizado*, *Inferior Direito*, *Inferior Esquerdo*, *Superior Direito (Padrão ABNT)*, *Superior Centralizado* e *Superior Esquerdo*.
   - **3 Formatos + Opção de Capa:** escolha entre `47`, `Pág. 47` ou `47 / N`, marque **Ocultar número na 1ª página (capa)** se desejar e confira a **Prévia em tempo real** antes de exportar.
4. **OCR Pesquisável Multilíngue (`por + eng + spa`) e Sufixo `_ocr`:**
   - Reconhece simultaneamente textos em **Português**, **Inglês** e **Espanhol**, gerando a camada de texto selecionável e pesquisável sobre o PDF.
   - O arquivo final é salvo automaticamente com o sufixo editável **`_ocr`** (ex.: `Documento_ocr.pdf`), com opção de manter também a cópia sem OCR.
   - Para copiar rapidamente o texto de apenas uma página sem exportar PDF, clique em **Texto OCR** na barra superior.

![Exportação PDF com Numeração ABNT e OCR](screenshots/08-exportar-pdf-numeracao-ocr.png)  
*Figura 9 — Painel de exportação configurado para Folha A4, numeração iniciando em 47 no canto Superior Direito (ABNT) e OCR multilíngue com sufixo _ocr.*

---

## 11. Personalização Visual e Referência Geral de Atalhos

No canto superior direito, clique no ícone de **Sol / Lua** para alternar entre **Tema Escuro** e **Tema Claro**, ou no ícone de **Paleta** para escolher a cor dos botões e destaques (8 cores prontas + seletor livre RGB):

![Tema Claro com Cor Esmeralda Personalizada](screenshots/10-tema-claro-personalizado.png)  
*Figura 10 — Interface em Tema Claro com cor de destaque Esmeralda e menu Aparência e Preferências aberto.*

### Tabela de Atalhos de Teclado e Mouse

| Atalho | Função |
| :--- | :--- |
| `F9` *(editável na aba Captura)* | Inicia nova captura ou executa captura instantânea em série na posição travada |
| `ESC` | Encerra Captura por Rolagem / Sequência Automática ou cancela seleção na tela |
| `Espaço` *(na seleção Padrão/Fixo)* | Trava / destrava a posição `(X, Y)` para captura em série |
| `Roda do Mouse` *(em Auto-detectar)* | Após o 1º clique verde, rolar p/ frente expande e p/ trás reduz a borda detectada |
| `←` / `→` ou `PgUp` / `PgDn` | Navega para a página anterior / próxima página no palco |
| `Duplo Clique` *(na Mesa de Luz)* | Abre a página clicada diretamente no modo de edição individual |
| `Ctrl + Clique` / `Shift + Clique` | Seleção múltipla alternada / seleção de intervalo na bandeja ou Mesa de Luz |
| `Ctrl + V` | Cola print ou imagem da área de transferência direto para a bandeja |
| `Ctrl + C` | Copia a imagem ativa em alta resolução para a área de transferência |
| `Ctrl + Z` / `Ctrl + Y` | Desfaz / Refaz edições, recortes, anotações, limpeza Scanner e Upscaling |
| `Ctrl + A` / `Delete` | Seleciona todas as páginas / Exclui páginas ou anotação selecionada |

---

## 12. Solução de Problemas, Motores Embarcados e Direitos Autorais

### Perguntas Frequentes e Solução de Problemas

| Situação | Solução Recomendada |
| :--- | :--- |
| **O atalho `F9` já é usado por outro programa** | Na aba **Captura → Atalho de Captura**, clique no botão de gravação e pressione qualquer tecla ou combinação (ex.: `F8`, `Ctrl + Shift + S`, `Alt + C`). |
| **Notebook sem placa de vídeo dedicada** | Deixe o motor de Upscaling em **Automático** ou **Modo Leve CPU**: o app utiliza `libvips` C++ multi-core sem exigir driver Vulkan. |
| **Páginas de e-book com fundo cinza ou creme** | Ative **Clarear fundo junto ao Upscaling** ou clique em **Scanner** antes de exportar o PDF para obter fundo branco puro (`#FFFFFF`) e OCR mais preciso. |
| **Documento longo com figuras e quadros na rolagem** | Mantenha **"Proteger linhas, figuras, quadros e tabelas"** ativo na sub-aba *Rolagem* e escolha divisão em *Páginas Padrão (A4)*. |

---

### Direitos Autorais e Créditos

**Captura & Upscale Studio — Versão 1.0.0**  
© 2026 **Márcio Guimarães**. Todos os direitos reservados.

Desenvolvido para Windows 10/11 (64 bits) integrando motores locais de código aberto:
- **Electron & React** (MIT) — interface gráfica multiplataforma
- **Sharp / libvips** (Apache-2.0 / LGPL) — processamento matricial e composição vetorial SVG
- **Real-ESRGAN ncnn-vulkan** (BSD-3-Clause) — super-resolução neural acelerada por GPU Vulkan
- **PDFium** (Apache-2.0) — importação e renderização nativa de páginas PDF
- **Tesseract OCR 5** (Apache-2.0) — reconhecimento óptico de caracteres multilíngue (`por`, `eng`, `spa`)
- **OpenJPEG 2.5** (BSD-2-Clause) — codificação arquivística JPEG 2000 (`.jpx`)
- **pdf-lib** (MIT) — montagem vetorial e paginação PDF
