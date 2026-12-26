# Captura & Upscale Studio v1.0.0 — Lançamento Oficial

**Autor:** Márcio Guimarães  
**Direitos Autorais:** © 2026 Márcio Guimarães. Todos os direitos reservados.

Primeira versão estável do **Captura & Upscale Studio**, estúdio desktop **100% offline** para Windows 10/11 (64 bits) voltado à captura inteligente multi-monitor, rolagem automática com proteção geométrica de figuras, quadros e tabelas, anotações vetoriais estilo Snagit, Upscaling por IA (GPU Vulkan + fallback rápido CPU), limpeza de página (Efeito Scanner Pré-OCR) e geração de PDFs uniformes com numeração configurável e OCR multilíngue (`por + eng + spa`).

---

## Downloads (Windows 10 / 11 — 64 bits • 100% Offline)

Todos os motores nativos (`Real-ESRGAN Vulkan`, `libvips`, `PDFium`, `Tesseract 5 OCR por+eng+spa`, `OpenJPEG 2.5` e `Win32 Scroll Helper`) já estão embutidos nos pacotes abaixo — não é necessário instalar dependências externas:

| Arquivo | Descrição |
| :--- | :--- |
| **`CapturaUpscaleStudio Setup 1.0.0.exe`** | Instalador completo NSIS (permite escolher a pasta de destino e cria atalhos na Área de Trabalho e no Menu Iniciar). |
| **`CapturaUpscaleStudio 1.0.0.exe`** | Versão Portátil (executável único — basta abrir e usar sem precisar instalar). |
| **`Manual-Captura-Upscale-Studio.pdf`** | Manual oficial do usuário diagramado em PDF com todas as telas reais do aplicativo. |

---

## Destaques da Versão 1.0.0

- **Captura Multi-Monitor & Auto-Detecção em 2 Cliques:** suporte completo a múltiplos monitores (horizontais e verticais) nos modos *Área Livre*, *Tamanhos Padrão* (`A4`, `A5`, `Carta`, `Ofício`, `B5`, `16:9`, `4:3`) e *Tamanho Fixo (`px`)* com auto-detecção de bordas controlada pela roda do mouse e trava de captura em série (`F9`).
- **Rolagem Contínua com Proteção Editorial + Sequência Automática:** costura adaptativa sem perda de parágrafos, fatiamento em folhas A4/personalizadas protegendo linhas, imagens, quadros sólidos/tracejados/pontilhados de cantos arredondados e tabelas ABNT/APA (com redução proporcional automática quando uma figura excede a altura da folha), além de captura automática por tempo ou por detecção de mudança de página.
- **Gestão de Projetos, PDFium, Inserção Sequencial & Modo Mesa de Luz:** pastas de projeto com sincronização instantânea de imagens, lista de *Projetos Recentes* em 1 clique, importação nativa de PDFs existentes para a bandeja, **inserção sequencial de novas capturas imediatamente a partir da miniatura selecionada** e modo *Mesa de Luz* em grade completa com **campo numérico direto (`< [N] >`) entre as setas** para mover páginas instantaneamente em projetos com centenas de capturas.
- **Anotações Snagit & Recorte em Lote:** setas, textos, marca-texto, retângulos, elipses, balões e carimbos numerados (`1, 2, 3...`), mais ferramenta de recorte móvel individual e em lote com `Desfazer / Refazer`.
- **Upscaling Híbrido (IA Vulkan / CPU) & Limpeza Scanner:** perfis dedicados para *Texto/Apostilas*, *Misto* e *Fotografia* (`1x` a `4x`), comparador deslizante *Antes / Depois* e filtro *Efeito Scanner* (`#FFFFFF`) nos modos *Manter Cores* e *Preto & Branco*.
- **Exportação PDF, Numeração Configurável, JPX & OCR (`_ocr`):** geração de PDF Único, PDFs Individuais e Imagens (`PNG`, `JPG`, `JPX`), numeração vetorial a partir de qualquer página inicial (6 posições incluindo *Superior Direito ABNT*) e OCR offline em Português, Inglês e Espanhol.
- **Interface Responsiva e Personalizável:** barra superior adaptativa com menu suspenso `+N ▾ Mais` para janelas estreitas, bandeja inferior redimensionável e temas Claro/Escuro com seletor livre de cores de destaque.

---

## Documentação

- [Manual Completo em Markdown](https://github.com/marcioandrei/Captura-Upscale-Studio/blob/main/docs/MANUAL.md)
- [Manual Oficial Ilustrado em PDF](https://github.com/marcioandrei/Captura-Upscale-Studio/blob/main/docs/Manual-Captura-Upscale-Studio.pdf)

---

© 2026 **Márcio Guimarães**. Todos os direitos reservados.
