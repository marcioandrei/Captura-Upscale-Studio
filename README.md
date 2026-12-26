# Captura & Upscale Studio

**Versão:** 1.0.0  
**Plataforma:** Windows 10 / Windows 11 (64 bits)  
**Autor:** Márcio Guimarães  
**Direitos Autorais:** © 2026 Márcio Guimarães. Todos os direitos reservados.

---

Aplicativo desktop Windows **100% offline** em **Electron + React + TypeScript** com motores nativos C++ embarcados (`Real-ESRGAN Vulkan`, `libvips`, `PDFium`, `Tesseract 5 OCR`, `OpenJPEG` e `Win32 Scroll Helper`) para captura inteligente de livros, apostilas, artigos e interfaces, melhoria de resolução por IA, limpeza de página e geração de PDFs uniformes com OCR multilíngue.

![Visão Geral do Captura & Upscale Studio](docs/screenshots/02-editor-captura.png)

---

## Principais Recursos

- **Captura Multi-Monitor Inteligente (Monitores Horizontais e Verticais)**:
  - **Área Livre**: seleção imediata com 1 clique em qualquer monitor conectado.
  - **Tamanhos Padrão**: **A4, A5, Carta, Ofício, B5, 16:9 e 4:3** (Retrato e Paisagem) com trava de posição para páginas uniformes.
  - **Tamanho Fixo Personalizado (`px`)**: digitação exata, medição arrastando na tela e **Auto-detecção de Bordas de Página** em 2 cliques com ajuste dinâmico pela roda do mouse.
  - **Captura por Rolagem Automática**: rola documentos extensos automaticamente até o final (ou tecla `ESC`), aguarda estabilização da animação suave, costura os quadros com sobreposição verificada e fatia em páginas A4/personalizadas com margem configurável, **proteção de linhas, figuras, quadros (sólidos, tracejados ou pontilhados com cantos arredondados) e tabelas ABNT/APA** e **redução proporcional automática** de figuras maiores que a folha.
  - **Sequência Automática**: disparo periódico por **Tempo (s)** ou detecção inteligente de **Mudança de Página** com atraso pós-virada configurável.
  - **Atalho Global Personalizável** (padrão `F9`).
- **Gestão de Projetos, Importação de PDF & Modo Mesa de Luz**:
  - **Pastas de Projeto com Salvamento Automático**: cria uma pasta dedicada onde todas as páginas capturadas, anotadas e melhoradas são sincronizadas automaticamente (`001_...png`, `002_...png`).
  - **Projetos Recentes (1 Clique)**: alterne instantaneamente entre projetos na janela inicial ou pelo menu superior **Recentes**.
  - **Importação Nativa de PDF (`PDFium`)**: importe qualquer `.pdf` existente para a bandeja para aplicar recorte em lote, limpeza de fundo, Upscaling por IA e reexportação com novo `_ocr.pdf`.
  - **Modo Mesa de Luz (Visualização em Grade)**: inspecione dezenas ou centenas de páginas em grade responsiva (*Compacto*, *Médio*, *Grande*), com seleção múltipla (`Ctrl` / `Shift`), reordenação por *drag-and-drop* ou **digitação direta do número da posição (`< [N] >`)**, ações em lote e duplo clique para edição individual.
  - **Bandeja Inferior Redimensionável & Inserção Sequencial**: altura ajustável, inserção automática de novas capturas imediatamente a partir da miniatura selecionada (avançando em sequência), campo numérico `< [N] >` entre as setas para mover páginas instantaneamente, setas flutuantes laterais e navegação por `PgUp` / `PgDn` / `←` / `→`.
- **Anotações Vetoriais (Estilo Snagit) & Recorte em Lote**:
  - **Setas**, **Caixas de Texto**, **Marca-texto**, **Retângulos**, **Elipses**, **Balões (Callouts)** e **Carimbos Numerados (`1, 2, 3...`) / Símbolos**.
  - **Recorte (`Crop`) Móvel** com `Largura × Altura` exatas aplicável na página atual, nas selecionadas ou em todas as páginas, com Desfazer/Refazer (`Ctrl+Z` / `Ctrl+Y`).
- **Upscaling Local (IA GPU Vulkan + CPU) & Limpeza Scanner (Pré-OCR)**:
  - **IA Real-ESRGAN (`ncnn-vulkan`)** com perfis *Texto/Apostilas*, *Misto* e *Fotografia* (`1x` a `4x`) + fallback automático para **Modo Leve CPU (`libvips` Lanczos3 + CAS)** em notebooks sem GPU dedicada.
  - **Filtro Limpeza de Página / Efeito Scanner**: converte fundos acinzentados ou amarelados em branco puro (`#FFFFFF`) preservando ilustrações coloridas ou convertendo para Preto & Branco de alto contraste.
  - Comparador deslizante **Antes / Depois**.
- **Exportação, Numeração & OCR Multilíngue (`por + eng + spa`)**:
  - **PDF Único** uniforme, **PDFs Individuais** e **Imagens (`PNG`, `JPG`, `JPX` / JPEG 2000)**.
  - **Numeração de Páginas Configurável no PDF**: valor inicial personalizado (`Numerar a partir de`), 6 posições na folha (incluindo *Superior Direito* padrão ABNT), 3 formatos (`47`, `Pág. 47`, `47 / N`) e ocultação opcional na 1ª página (capa).
  - **OCR Offline via Tesseract** em Português, Inglês e Espanhol gerando PDF pesquisável com sufixo editável (padrão `_ocr`).
  - **Barra Superior Responsiva (`+N ▾ Mais`) + Temas Claro / Escuro e Cores de Destaque**.

---

## Documentação Oficial

- **[Manual Completo do Usuário (Markdown)](docs/MANUAL.md)**
- **[Manual Oficial Ilustrado (PDF)](docs/Manual-Captura-Upscale-Studio.pdf)**
- **[Notas de Lançamento v1.0.0](docs/RELEASE_v1.0.0.md)**

---

## Download e Execução

Na aba **[Releases](https://github.com/marcioandrei/Captura-Upscale-Studio/releases)** estão disponíveis os pacotes prontos para Windows 10/11 (64 bits) com todos os motores nativos já embutidos (100% offline):

- **`CapturaUpscaleStudio Setup 1.0.0.exe`** — Instalador completo NSIS (permite escolher a pasta e cria atalhos na Área de Trabalho e Menu Iniciar).
- **`CapturaUpscaleStudio 1.0.0.exe`** — Versão Portátil (executável único, sem necessidade de instalar).

### Desenvolvimento Local (Código-Fonte)

```bash
npm install
npm run dev      # Modo desenvolvimento (Vite + Electron)
npm start        # Compila e inicia o aplicativo
npm run dist     # Gera o instalador NSIS e o executável portátil em release/
```

---

## Direitos Autorais

**Captura & Upscale Studio v1.0.0**  
© 2026 **Márcio Guimarães**. Todos os direitos reservados.
