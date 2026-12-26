const { app, BrowserWindow, ipcMain, net, protocol, session } = require('electron');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const sharp = require('../node_modules/sharp');
const { PDFDocument, StandardFonts, rgb } = require('../node_modules/pdf-lib');
const { renderAnnotationsOntoImage } = require('../dist-electron/imageEngine');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-media',
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      bypassCSP: true,
      stream: true,
    },
  },
]);

const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const DOCS_DIR = path.join(ROOT, 'docs');
const SHOTS_DIR = path.join(DOCS_DIR, 'screenshots');

fs.mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Prevent Electron from quitting when the screenshot window closes before printToPDF runs!
app.on('window-all-closed', () => {});

function startDistServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function makeThumbDataUrl(pngPath) {
  const buf = await sharp(pngPath)
    .resize({ width: 340, height: 260, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

async function generateDemoPages(workDir) {
  const W = 960;
  const H = 1358; // exact A4 proportion

  const pagesSvg = [
    // Page 1: Rich Academic Book Cover
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs>
        <linearGradient id="cov" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="55%" stop-color="#1e3a8a"/>
          <stop offset="100%" stop-color="#0284c7"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#cov)"/>
      <circle cx="820" cy="180" r="240" fill="rgba(255,255,255,0.06)"/>
      <circle cx="140" cy="1180" r="290" fill="rgba(56,189,248,0.09)"/>
      <rect x="84" y="96" width="270" height="40" rx="20" fill="rgba(255,255,255,0.16)"/>
      <text x="219" y="122" fill="#e0f2fe" font-family="Segoe UI, Arial" font-size="16" font-weight="bold" text-anchor="middle">COLEÇÃO NEUROCIÊNCIA APLICADA</text>
      <text x="84" y="340" fill="#ffffff" font-family="Segoe UI, Arial" font-size="54" font-weight="bold">Neuropsicologia</text>
      <text x="84" y="408" fill="#ffffff" font-family="Segoe UI, Arial" font-size="54" font-weight="bold">da Aprendizagem</text>
      <text x="84" y="486" fill="#bae6fd" font-family="Segoe UI, Arial" font-size="25">Avaliação Clínica, Critérios Diagnósticos e</text>
      <text x="84" y="522" fill="#bae6fd" font-family="Segoe UI, Arial" font-size="25">Intervenções Baseadas em Evidências</text>
      <rect x="84" y="640" width="792" height="390" rx="18" fill="rgba(15,23,42,0.52)" stroke="rgba(186,230,253,0.35)" stroke-width="2"/>
      <text x="124" y="706" fill="#38bdf8" font-family="Segoe UI, Arial" font-size="20" font-weight="bold">SUMÁRIO DO CAPÍTULO 2</text>
      <text x="124" y="758" fill="#f1f5f9" font-family="Segoe UI, Arial" font-size="22">2.1  Desenvolvimento das Funções Executivas ............... 47</text>
      <text x="124" y="806" fill="#f1f5f9" font-family="Segoe UI, Arial" font-size="22">2.2  Especificadores Clínicos (Leitura, Escrita e Cálculo) ... 48</text>
      <text x="124" y="854" fill="#f1f5f9" font-family="Segoe UI, Arial" font-size="22">2.3  Protocolos Multiprofissionais e Adaptações ............ 51</text>
      <text x="124" y="902" fill="#f1f5f9" font-family="Segoe UI, Arial" font-size="22">2.4  Indicadores Quantitativos e Prevalência Escolar ....... 53</text>
      <text x="84" y="1245" fill="#e2e8f0" font-family="Segoe UI, Arial" font-size="22" font-weight="bold">Edição Acadêmica Revisada • 300 DPI</text>
    </svg>`,

    // Page 2: Academic Flowchart Diagram (DSM-5-TR style framed box)
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="100%" height="100%" fill="#ffffff"/>
      <text x="82" y="78" fill="#64748b" font-family="Segoe UI, Arial" font-size="16" font-weight="bold">CAPÍTULO 2 • TRANSTORNOS ESPECÍFICOS DA APRENDIZAGEM</text>
      <line x1="82" y1="94" x2="878" y2="94" stroke="#cbd5e1" stroke-width="1.5"/>
      <text x="82" y="148" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">A caracterização clínica contemporânea exige a identificação precisa dos domínios</text>
      <text x="82" y="182" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">acadêmicos comprometidos, articulando observação pedagógica longitudinal e</text>
      <text x="82" y="216" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">instrumentos psicométricos padronizados para a população escolar brasileira.</text>

      <rect x="88" y="268" width="784" height="760" fill="#ffffff" stroke="#64748b" stroke-width="1.8"/>
      <rect x="122" y="420" width="52" height="440" rx="6" fill="#e2e8f0"/>
      <text x="155" y="640" fill="#1e293b" font-family="Segoe UI, Arial" font-size="20" font-weight="bold" text-anchor="middle" transform="rotate(-90 155 640)">ESPECIFICADORES CLÍNICOS</text>

      <line x1="174" y1="640" x2="218" y2="640" stroke="#475569" stroke-width="2"/>
      <line x1="218" y1="395" x2="218" y2="885" stroke="#475569" stroke-width="2"/>
      <line x1="218" y1="395" x2="254" y2="395" stroke="#475569" stroke-width="2"/>
      <line x1="218" y1="640" x2="254" y2="640" stroke="#475569" stroke-width="2"/>
      <line x1="218" y1="885" x2="254" y2="885" stroke="#475569" stroke-width="2"/>

      <rect x="256" y="330" width="248" height="130" rx="8" fill="#eff6ff" stroke="#93c5fd" stroke-width="1.5"/>
      <text x="380" y="378" fill="#1e3a8a" font-family="Segoe UI, Arial" font-size="19" font-weight="bold" text-anchor="middle">F81.0 — Leitura</text>
      <text x="380" y="408" fill="#334155" font-family="Segoe UI, Arial" font-size="16" text-anchor="middle">Precisão, velocidade, fluência</text>
      <text x="380" y="432" fill="#334155" font-family="Segoe UI, Arial" font-size="16" text-anchor="middle">e compreensão leitora</text>

      <rect x="256" y="575" width="248" height="130" rx="8" fill="#f0fdf4" stroke="#86efac" stroke-width="1.5"/>
      <text x="380" y="623" fill="#14532d" font-family="Segoe UI, Arial" font-size="19" font-weight="bold" text-anchor="middle">F81.1 — Expressão Escrita</text>
      <text x="380" y="653" fill="#334155" font-family="Segoe UI, Arial" font-size="16" text-anchor="middle">Ortografia, gramática, pontuação</text>
      <text x="380" y="677" fill="#334155" font-family="Segoe UI, Arial" font-size="16" text-anchor="middle">e clareza textual</text>

      <rect x="256" y="820" width="248" height="130" rx="8" fill="#fefce8" stroke="#fde047" stroke-width="1.5"/>
      <text x="380" y="868" fill="#713f12" font-family="Segoe UI, Arial" font-size="19" font-weight="bold" text-anchor="middle">F81.2 — Matemática</text>
      <text x="380" y="898" fill="#334155" font-family="Segoe UI, Arial" font-size="16" text-anchor="middle">Senso numérico, fatos aritméticos</text>
      <text x="380" y="922" fill="#334155" font-family="Segoe UI, Arial" font-size="16" text-anchor="middle">e raciocínio quantitativo</text>

      <rect x="572" y="355" width="256" height="80" rx="8" fill="#1e3a8a"/>
      <text x="700" y="402" fill="#ffffff" font-family="Segoe UI, Arial" font-size="19" font-weight="bold" text-anchor="middle">Perfil Dislexia</text>
      <line x1="504" y1="395" x2="572" y2="395" stroke="#1e3a8a" stroke-width="2" stroke-dasharray="6,5"/>

      <rect x="572" y="600" width="256" height="80" rx="8" fill="#15803d"/>
      <text x="700" y="647" fill="#ffffff" font-family="Segoe UI, Arial" font-size="19" font-weight="bold" text-anchor="middle">Disortografia / Escrita</text>
      <line x1="504" y1="640" x2="572" y2="640" stroke="#15803d" stroke-width="2" stroke-dasharray="6,5"/>

      <rect x="572" y="845" width="256" height="80" rx="8" fill="#b45309"/>
      <text x="700" y="892" fill="#ffffff" font-family="Segoe UI, Arial" font-size="19" font-weight="bold" text-anchor="middle">Perfil Discalculia</text>
      <line x1="504" y1="885" x2="572" y2="885" stroke="#b45309" stroke-width="2" stroke-dasharray="6,5"/>

      <text x="88" y="1062" fill="#0f172a" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">Figura 1 — Especificadores diagnósticos nos transtornos específicos da aprendizagem.</text>
      <text x="82" y="1134" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">Ao professor e à equipe multiprofissional cabe reconhecer precocemente os sinais</text>
      <text x="82" y="1168" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">de alerta e estruturar intervenções preventivas em camadas de suporte escolar.</text>
    </svg>`,

    // Page 3: Dotted Rounded Box ("PARA SABER MAIS...") from Scroll Slicing
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="100%" height="100%" fill="#ffffff"/>
      <text x="82" y="78" fill="#64748b" font-family="Segoe UI, Arial" font-size="16" font-weight="bold">CAPÍTULO 2 • RECURSOS E DIRETRIZES INTERNACIONAIS</text>
      <line x1="82" y1="94" x2="878" y2="94" stroke="#cbd5e1" stroke-width="1.5"/>
      <text x="82" y="150" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">A articulação contínua entre escola, família e serviços especializados fortalece</text>
      <text x="82" y="184" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">a inclusão escolar e evita rotulações diagnósticas precipitadas na infância.</text>

      <rect x="78" y="246" width="804" height="820" rx="18" ry="18" fill="#fcfdff" stroke="#64748b" stroke-width="2" stroke-dasharray="3,6"/>
      <text x="122" y="318" fill="#1e293b" font-family="Segoe UI, Arial" font-size="26" font-weight="bold">PARA SABER MAIS...</text>
      <text x="122" y="382" fill="#1e293b" font-family="Segoe UI, Arial" font-size="21">Diversas organizações científicas internacionais e nacionais desempenham</text>
      <text x="122" y="416" fill="#1e293b" font-family="Segoe UI, Arial" font-size="21">papel central na difusão de práticas educacionais baseadas em evidências,</text>
      <text x="122" y="450" fill="#1e293b" font-family="Segoe UI, Arial" font-size="21">oferecendo diretrizes abertas para educadores, clínicos e pesquisadores:</text>

      <circle cx="136" cy="528" r="5" fill="#0f172a"/>
      <text x="158" y="535" fill="#0f172a" font-family="Segoe UI, Arial" font-size="20" font-weight="bold">Associação Brasileira de Dislexia (ABD):</text>
      <text x="158" y="566" fill="#2563eb" font-family="Segoe UI, Arial" font-size="19">https://www.dislexia.org.br/</text>

      <circle cx="136" cy="634" r="5" fill="#0f172a"/>
      <text x="158" y="641" fill="#0f172a" font-family="Segoe UI, Arial" font-size="20" font-weight="bold">Instituto ABCD — Aprendizagem e Neurodesenvolvimento:</text>
      <text x="158" y="672" fill="#2563eb" font-family="Segoe UI, Arial" font-size="19">https://www.institutoabcd.org.br/</text>

      <circle cx="136" cy="740" r="5" fill="#0f172a"/>
      <text x="158" y="747" fill="#0f172a" font-family="Segoe UI, Arial" font-size="20" font-weight="bold">International Dyslexia Association (IDA):</text>
      <text x="158" y="778" fill="#2563eb" font-family="Segoe UI, Arial" font-size="19">https://dyslexiaida.org/</text>

      <circle cx="136" cy="846" r="5" fill="#0f172a"/>
      <text x="158" y="853" fill="#0f172a" font-family="Segoe UI, Arial" font-size="20" font-weight="bold">European Dyslexia Association (EDA):</text>
      <text x="158" y="884" fill="#2563eb" font-family="Segoe UI, Arial" font-size="19">https://eda-info.eu/</text>

      <rect x="122" y="936" width="716" height="84" rx="10" fill="#eff6ff"/>
      <text x="146" y="974" fill="#1e3a8a" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">Quadro capturado por Rolagem Automática sem quebra de borda pontilhada</text>
      <text x="146" y="1001" fill="#334155" font-family="Segoe UI, Arial" font-size="16">Fatiamento inteligente em Folha A4 com margem branca configurável de 15 mm.</text>

      <text x="82" y="1146" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">Nas seções seguintes, examinam-se os indicadores quantitativos de resposta</text>
      <text x="82" y="1180" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">à intervenção fonológica nos anos iniciais do ensino fundamental.</text>
    </svg>`,

    // Page 4: Borderless ABNT Table
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="100%" height="100%" fill="#ffffff"/>
      <text x="82" y="78" fill="#64748b" font-family="Segoe UI, Arial" font-size="16" font-weight="bold">CAPÍTULO 2 • INDICADORES PSICOMÉTRICOS</text>
      <line x1="82" y1="94" x2="878" y2="94" stroke="#cbd5e1" stroke-width="1.5"/>
      <text x="82" y="152" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">A Tabela 1 sintetiza os índices médios de precisão e fluência obtidos antes e</text>
      <text x="82" y="186" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">após o programa estruturado de remediação fonológica de 16 semanas.</text>

      <text x="82" y="264" fill="#0f172a" font-family="Segoe UI, Arial" font-size="20" font-weight="bold">Tabela 1 — Desempenho médio por subteste antes e após intervenção (N = 128)</text>
      <line x1="82" y1="284" x2="878" y2="284" stroke="#0f172a" stroke-width="2.5"/>
      <text x="98" y="322" fill="#0f172a" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">Domínio Avaliado</text>
      <text x="460" y="322" fill="#0f172a" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">Pré-Teste (DP)</text>
      <text x="645" y="322" fill="#0f172a" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">Pós-Teste (DP)</text>
      <text x="815" y="322" fill="#0f172a" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">d</text>
      <line x1="82" y1="340" x2="878" y2="340" stroke="#334155" stroke-width="1.5"/>

      <text x="98" y="388" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">Consciência Fonêmica</text>
      <text x="460" y="388" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">54,2 (8,4)</text>
      <text x="645" y="388" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">79,6 (7,1)</text>
      <text x="805" y="388" fill="#15803d" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">1,18</text>

      <text x="98" y="440" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">Leitura de Pseudopalavras</text>
      <text x="460" y="440" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">48,9 (9,2)</text>
      <text x="645" y="440" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">74,3 (8,0)</text>
      <text x="805" y="440" fill="#15803d" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">1,04</text>

      <text x="98" y="492" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">Fluência Textual (PPM)</text>
      <text x="460" y="492" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">61,5 (11,3)</text>
      <text x="645" y="492" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">88,4 (10,2)</text>
      <text x="805" y="492" fill="#15803d" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">0,96</text>

      <text x="98" y="544" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">Compreensão Inferencial</text>
      <text x="460" y="544" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">66,0 (10,1)</text>
      <text x="645" y="544" fill="#1e293b" font-family="Segoe UI, Arial" font-size="18">84,7 (8,9)</text>
      <text x="805" y="544" fill="#15803d" font-family="Segoe UI, Arial" font-size="18" font-weight="bold">0,89</text>

      <line x1="82" y1="574" x2="878" y2="574" stroke="#0f172a" stroke-width="2.5"/>
      <text x="82" y="604" fill="#475569" font-family="Segoe UI, Arial" font-size="16">Fonte: Dados empíricos do Laboratório de Neuropsicologia Escolar (2026).</text>

      <text x="82" y="692" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">Observa-se tamanho de efeito elevado (d &gt; 0,80) em todas as variáveis críticas,</text>
      <text x="82" y="726" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="22">confirmando a eficácia do treinamento explícito de correspondência grafema-fonema.</text>
    </svg>`,
  ];

  const savedPaths = [];
  for (let i = 0; i < pagesSvg.length; i++) {
    const p = path.join(workDir, `demo_p${i + 1}.png`);
    await sharp(Buffer.from(pagesSvg[i], 'utf8')).png().toFile(p);
    savedPaths.push(p);
  }

  // Page 5: Annotated version of Page 4 (Snagit-style vector annotations!)
  const p5Clean = path.join(workDir, 'demo_p5_clean.png');
  fs.copyFileSync(savedPaths[3], p5Clean);
  const p5Baked = path.join(workDir, 'demo_p5_annotated.png');
  const demoAnnotations = [
    {
      id: 'ann-hl-1',
      type: 'shape',
      shapeKind: 'highlight',
      color: '#eab308',
      x: 0.095,
      y: 0.264,
      w: 0.78,
      h: 0.032,
      strokeWidth: 4,
    },
    {
      id: 'ann-rect-1',
      type: 'shape',
      shapeKind: 'rect',
      color: '#ef4444',
      x: 0.825,
      y: 0.258,
      w: 0.088,
      h: 0.165,
      strokeWidth: 6,
    },
    {
      id: 'ann-arr-1',
      type: 'arrow',
      color: '#ef4444',
      x1: 0.69,
      y1: 0.60,
      x2: 0.84,
      y2: 0.435,
      strokeWidth: 7,
    },
    {
      id: 'ann-call-1',
      type: 'shape',
      shapeKind: 'callout',
      color: '#2563eb',
      x: 0.42,
      y: 0.59,
      w: 0.46,
      h: 0.078,
      strokeWidth: 5,
      text: 'Tamanho de efeito elevado (d = 1,18)\napós intervenção estruturada',
    },
    {
      id: 'ann-st-1',
      type: 'stamp',
      color: '#16a34a',
      x: 0.062,
      y: 0.28,
      label: '1',
      sizePct: 3.8,
    },
    {
      id: 'ann-st-2',
      type: 'stamp',
      color: '#16a34a',
      x: 0.062,
      y: 0.36,
      label: '2',
      sizePct: 3.8,
    },
  ];
  await renderAnnotationsOntoImage(p5Clean, p5Baked, demoAnnotations);

  // Page 6: Before / After Upscaling + Scanner Cleanup Demo Page!
  // Base (Before): lower resolution, slightly blurred & warm gray/sepia paper (#e3ded1)
  const p6HighSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="100%" height="100%" fill="#ffffff"/>
    <text x="82" y="96" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="34" font-weight="bold">2.3  Nitidez Tipográfica e Limpeza Pré-OCR</text>
    <line x1="82" y1="118" x2="878" y2="118" stroke="#0f172a" stroke-width="2"/>
    <text x="82" y="182" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="25">A super-resolução neural (Real-ESRGAN Vulkan) reconstrói as hastes e</text>
    <text x="82" y="222" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="25">serifas das letras a partir de capturas reduzidas, enquanto o filtro</text>
    <text x="82" y="262" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="25">Efeito Scanner converte fundos acinzentados em branco puro (#FFFFFF).</text>

    <rect x="82" y="325" width="796" height="320" rx="12" fill="#f8fafc" stroke="#2563eb" stroke-width="2.5"/>
    <text x="118" y="382" fill="#1e3a8a" font-family="Segoe UI, Arial" font-size="26" font-weight="bold">Comparação Direta no Palco (Antes × Depois)</text>
    <text x="118" y="434" fill="#1e293b" font-family="Segoe UI, Arial" font-size="22">• Esquerda (Original): papel acinzentado/amarelado e baixa definição.</text>
    <text x="118" y="476" fill="#1e293b" font-family="Segoe UI, Arial" font-size="22">• Direita (2x IA + Scanner): fundo branco puro e contornos cristalinos.</text>
    <text x="118" y="518" fill="#15803d" font-family="Segoe UI, Arial" font-size="22" font-weight="bold">• Resultado: PDF final mais leve e máxima precisão no Tesseract OCR.</text>
    <rect x="118" y="556" width="240" height="48" rx="8" fill="#2563eb"/>
    <text x="238" y="587" fill="#ffffff" font-family="Segoe UI, Arial" font-size="19" font-weight="bold" text-anchor="middle">300 DPI Pesquisável</text>

    <text x="82" y="730" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="25">Mesmo em notebooks sem placa de vídeo dedicada, o motor híbrido</text>
    <text x="82" y="770" fill="#0f172a" font-family="Georgia, Times New Roman" font-size="25">alterna automaticamente para o pipeline C++ libvips Lanczos3 + CAS.</text>
  </svg>`;

  const p6BeforeSvg = p6HighSvg
    .replace('fill="#ffffff"', 'fill="#dfd9ca"')
    .replace('fill="#f8fafc"', 'fill="#d7d1c1"');

  const p6Base = path.join(workDir, 'demo_p6_before.png');
  const p6Upscaled = path.join(workDir, 'demo_p6_after_2x.png');

  // Downscale and blur p6Base slightly to show authentic low-res screen grab vs 2x AI + Scanner!
  const lowBuf = await sharp(Buffer.from(p6BeforeSvg, 'utf8'))
    .resize(480, 679)
    .blur(0.8)
    .png()
    .toBuffer();
  await sharp(lowBuf).png().toFile(p6Base);
  await sharp(Buffer.from(p6HighSvg, 'utf8'))
    .resize(W * 2, H * 2, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toFile(p6Upscaled);

  // Build 8 CaptureItem objects
  const now = Date.now();
  const items = [
    {
      id: 'item-1',
      name: '001_Capa_Capitulo_02',
      createdAt: now - 80000,
      originalPath: savedPaths[0],
      basePath: savedPaths[0],
      cleanPath: savedPaths[0],
      activePath: savedPaths[0],
      thumbDataUrl: await makeThumbDataUrl(savedPaths[0]),
      width: W,
      height: H,
      baseWidth: W,
      baseHeight: H,
      upscaleInfo: { engine: 'vulkan-gpu', profile: 'mixed', scale: 2 },
      annotations: [],
      history: [],
      future: [],
    },
    {
      id: 'item-2',
      name: '002_Figura1_Especificadores',
      createdAt: now - 70000,
      originalPath: savedPaths[1],
      basePath: savedPaths[1],
      cleanPath: savedPaths[1],
      activePath: savedPaths[1],
      thumbDataUrl: await makeThumbDataUrl(savedPaths[1]),
      width: W,
      height: H,
      baseWidth: W,
      baseHeight: H,
      cropApplied: true,
      scannerCleaned: true,
      annotations: [],
      history: [{ basePath: savedPaths[1], activePath: savedPaths[1], width: W, height: H, baseWidth: W, baseHeight: H }],
      future: [],
    },
    {
      id: 'item-3',
      name: '003_Rolagem_Quadro_Pontilhado',
      createdAt: now - 60000,
      originalPath: savedPaths[2],
      basePath: savedPaths[2],
      cleanPath: savedPaths[2],
      activePath: savedPaths[2],
      thumbDataUrl: await makeThumbDataUrl(savedPaths[2]),
      width: W,
      height: H,
      baseWidth: W,
      baseHeight: H,
      scannerCleaned: true,
      annotations: [],
      history: [],
      future: [],
    },
    {
      id: 'item-4',
      name: '004_Tabela1_ABNT_Indicadores',
      createdAt: now - 50000,
      originalPath: savedPaths[3],
      basePath: savedPaths[3],
      cleanPath: savedPaths[3],
      activePath: savedPaths[3],
      thumbDataUrl: await makeThumbDataUrl(savedPaths[3]),
      width: W,
      height: H,
      baseWidth: W,
      baseHeight: H,
      upscaleInfo: { engine: 'vulkan-gpu', profile: 'text', scale: 2 },
      scannerCleaned: true,
      annotations: [],
      history: [],
      future: [],
    },
    {
      id: 'item-5',
      name: '005_Analise_Anotada_Snagit',
      createdAt: now - 40000,
      originalPath: p5Clean,
      basePath: p5Clean,
      cleanPath: p5Clean,
      activePath: p5Baked,
      thumbDataUrl: await makeThumbDataUrl(p5Baked),
      width: W,
      height: H,
      baseWidth: W,
      baseHeight: H,
      annotations: demoAnnotations,
      history: [{ basePath: p5Clean, activePath: p5Clean, width: W, height: H, baseWidth: W, baseHeight: H }],
      future: [],
    },
    {
      id: 'item-6',
      name: '006_Comparativo_Upscale_Scanner',
      createdAt: now - 30000,
      originalPath: p6Base,
      basePath: p6Base,
      upscaledPath: p6Upscaled,
      cleanPath: p6Upscaled,
      activePath: p6Upscaled,
      thumbDataUrl: await makeThumbDataUrl(p6Upscaled),
      width: W * 2,
      height: H * 2,
      baseWidth: 480,
      baseHeight: 679,
      upscaleInfo: { engine: 'vulkan-gpu', profile: 'text', scale: 4 },
      scannerCleaned: true,
      annotations: [],
      history: [{ basePath: p6Base, activePath: p6Base, width: 480, height: 679, baseWidth: 480, baseHeight: 679 }],
      future: [],
    },
    {
      id: 'item-7',
      name: '007_PDF_Importado_P01',
      createdAt: now - 20000,
      originalPath: savedPaths[1],
      basePath: savedPaths[1],
      cleanPath: savedPaths[1],
      activePath: savedPaths[1],
      thumbDataUrl: await makeThumbDataUrl(savedPaths[1]),
      width: W,
      height: H,
      baseWidth: W,
      baseHeight: H,
      cropApplied: true,
      upscaleInfo: { engine: 'vulkan-gpu', profile: 'text', scale: 2 },
      annotations: [],
      history: [],
      future: [],
    },
    {
      id: 'item-8',
      name: '008_PDF_Importado_P02',
      createdAt: now - 10000,
      originalPath: savedPaths[2],
      basePath: savedPaths[2],
      cleanPath: savedPaths[2],
      activePath: savedPaths[2],
      thumbDataUrl: await makeThumbDataUrl(savedPaths[2]),
      width: W,
      height: H,
      baseWidth: W,
      baseHeight: H,
      upscaleInfo: { engine: 'vulkan-gpu', profile: 'text', scale: 2 },
      scannerCleaned: true,
      annotations: [],
      history: [],
      future: [],
    },
  ];

  return items;
}

async function captureShot(win, filename) {
  await sleep(650);
  // Trigger a tiny repaint nudge so offscreen Chromium compositor flushes latest React paint
  await win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
  await sleep(180);
  const img = await win.webContents.capturePage();
  const fullPath = path.join(SHOTS_DIR, filename);
  fs.writeFileSync(fullPath, img.toPNG());
  console.log('[Manual] Captured screenshot:', filename);
}

function shotDataUri(filename) {
  const buf = fs.readFileSync(path.join(SHOTS_DIR, filename));
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function buildEditorialManualHtml() {
  const s01 = shotDataUri('01-boas-vindas-projetos.png');
  const s02 = shotDataUri('02-editor-captura.png');
  const s03 = shotDataUri('03-captura-rolagem-sequencia.png');
  const s04 = shotDataUri('04-mesa-de-luz.png');
  const s05 = shotDataUri('05-anotacoes-snagit.png');
  const s06 = shotDataUri('06-recorte-lote.png');
  const s07 = shotDataUri('07-upscale-scanner.png');
  const s08 = shotDataUri('08-exportar-pdf-numeracao-ocr.png');
  const s09 = shotDataUri('09-barra-responsiva-menu-mais.png');
  const s10 = shotDataUri('10-tema-claro-personalizado.png');

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>Manual Oficial do Usuário — Captura &amp; Upscale Studio v1.0.0</title>
<style>
  @page {
    size: A4;
    margin: 16mm 15mm 18mm 15mm;
  }
  @page :first {
    margin: 0;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
    color: #1e293b;
    line-height: 1.54;
    font-size: 9.8pt;
    background: #ffffff;
  }

  /* ==================== COVER PAGE ==================== */
  .cover {
    width: 210mm;
    height: 297mm;
    background: linear-gradient(152deg, #070b14 0%, #0f1d3d 48%, #1d4ed8 100%);
    color: #ffffff;
    padding: 24mm 20mm 20mm 20mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-after: always;
    position: relative;
    overflow: hidden;
  }
  .cover-orb-1 {
    position: absolute;
    top: -45mm;
    right: -35mm;
    width: 140mm;
    height: 140mm;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(56,189,248,0) 70%);
  }
  .cover-orb-2 {
    position: absolute;
    bottom: -50mm;
    left: -40mm;
    width: 150mm;
    height: 150mm;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(59,130,246,0.24) 0%, rgba(59,130,246,0) 70%);
  }
  .cover-top {
    position: relative;
    z-index: 2;
  }
  .cover-badge {
    display: inline-block;
    padding: 5px 14px;
    border-radius: 999px;
    background: rgba(56, 189, 248, 0.18);
    border: 1px solid rgba(125, 211, 252, 0.45);
    color: #bae6fd;
    font-size: 8.8pt;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    margin-bottom: 14px;
  }
  .cover h1 {
    font-size: 33pt;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.08;
    margin-bottom: 11px;
    color: #ffffff;
  }
  .cover .subtitle {
    font-size: 12.2pt;
    color: #cbd5e1;
    max-width: 166mm;
    line-height: 1.48;
  }
  .cover-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 14px;
  }
  .cover-pill {
    padding: 4px 11px;
    border-radius: 6px;
    background: rgba(15, 23, 42, 0.55);
    border: 1px solid rgba(148, 163, 184, 0.32);
    color: #e2e8f0;
    font-size: 8.4pt;
    font-weight: 600;
  }
  .cover-preview {
    position: relative;
    z-index: 2;
    margin: 10mm 0 8mm;
    border-radius: 11px;
    overflow: hidden;
    border: 2px solid rgba(255, 255, 255, 0.22);
    box-shadow: 0 24px 56px rgba(0, 0, 0, 0.58);
    background: #0b0f19;
  }
  .cover-preview img {
    width: 100%;
    display: block;
  }
  .cover-footer {
    position: relative;
    z-index: 2;
    border-top: 1px solid rgba(255, 255, 255, 0.2);
    padding-top: 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 9pt;
    color: #cbd5e1;
  }
  .cover-footer strong {
    color: #ffffff;
  }

  /* ==================== INTERIOR TYPOGRAPHY & LAYOUT ==================== */
  .page-break {
    page-break-before: always;
  }
  .chapter-header {
    page-break-after: avoid;
    margin-bottom: 10px;
  }
  .chapter-label {
    font-size: 8pt;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.11em;
    color: #2563eb;
    margin-bottom: 2px;
  }
  h2 {
    font-size: 16.5pt;
    font-weight: 800;
    color: #0f172a;
    border-bottom: 2px solid #e2e8f0;
    padding-bottom: 5px;
  }
  h3 {
    font-size: 11.4pt;
    font-weight: 700;
    color: #1e3a8a;
    margin: 11px 0 5px;
    page-break-after: avoid;
  }
  p {
    margin-bottom: 7px;
    color: #334155;
  }
  ul, ol {
    margin: 5px 0 9px 19px;
    color: #334155;
  }
  li {
    margin-bottom: 3.5px;
  }

  /* Feature cards grid */
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 9px;
    margin: 9px 0 12px;
    page-break-inside: avoid;
  }
  .feature-card {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 3.5px solid #2563eb;
    border-radius: 8px;
    padding: 8px 11px;
    page-break-inside: avoid;
  }
  .feature-card strong {
    display: block;
    color: #0f172a;
    font-size: 9.8pt;
    margin-bottom: 2px;
  }
  .feature-card p {
    font-size: 8.8pt;
    margin: 0;
    color: #475569;
    line-height: 1.44;
  }

  /* Table of Contents */
  .toc-box {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 13px 18px;
    margin: 10px 0 12px;
    page-break-inside: avoid;
  }
  .toc-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 4.5px 0;
    border-bottom: 1px dashed #cbd5e1;
    font-size: 9.4pt;
  }
  .toc-row:last-child { border-bottom: none; }
  .toc-row strong { color: #0f172a; }
  .toc-row span { color: #2563eb; font-weight: 700; font-size: 8.6pt; }

  /* Callout boxes */
  .callout {
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    border-left: 4px solid #2563eb;
    border-radius: 8px;
    padding: 8px 12px;
    margin: 9px 0;
    font-size: 9.1pt;
    color: #1e3a8a;
    page-break-inside: avoid;
  }
  .callout.tip {
    background: #f0fdf4;
    border-color: #bbf7d0;
    border-left-color: #16a34a;
    color: #14532d;
  }
  .callout.warn {
    background: #fffbeb;
    border-color: #fde68a;
    border-left-color: #d97706;
    color: #92400e;
  }

  /* Figures & Screenshots */
  .figure {
    margin: 9px 0 12px;
    page-break-inside: avoid;
  }
  .figure-frame {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    overflow: hidden;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.12);
    background: #0f172a;
    text-align: center;
  }
  .figure-frame img {
    width: 100%;
    max-height: 106mm;
    object-fit: contain;
    display: block;
    margin: 0 auto;
  }
  .figure-frame.tall img {
    max-height: 118mm;
  }
  .figure-frame.compact img {
    max-height: 67mm;
  }
  .figure-frame.medium img {
    max-height: 86mm;
  }
  .figcaption {
    font-size: 8.4pt;
    color: #64748b;
    text-align: center;
    margin-top: 5px;
    font-style: italic;
  }

  /* Tables */
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 8px 0 12px;
    font-size: 8.9pt;
    page-break-inside: avoid;
  }
  th {
    background: #0f172a;
    color: #ffffff;
    text-align: left;
    padding: 6px 9px;
    font-weight: 700;
  }
  td {
    border-bottom: 1px solid #e2e8f0;
    padding: 5.5px 9px;
    color: #334155;
    vertical-align: top;
  }
  tr:nth-child(even) td { background: #f8fafc; }
  code {
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    padding: 1px 5px;
    border-radius: 4px;
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8.5pt;
    color: #0f172a;
  }

  /* Copyright Card */
  .copyright-box {
    margin-top: 14px;
    padding: 14px 18px;
    border-radius: 10px;
    background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
    color: #f8fafc;
    page-break-inside: avoid;
  }
  .copyright-box h3 {
    color: #38bdf8;
    margin-top: 0;
  }
  .copyright-box p {
    color: #e2e8f0;
    margin-bottom: 4px;
  }
</style>
</head>
<body>

  <!-- ==================== PAGE 1: FULL-BLEED COVER ==================== -->
  <div class="cover">
    <div class="cover-orb-1"></div>
    <div class="cover-orb-2"></div>

    <div class="cover-top">
      <div class="cover-badge">Manual Oficial do Usuário • Versão 1.0.0</div>
      <h1>Captura &amp; Upscale Studio</h1>
      <p class="subtitle">
        Estúdio desktop 100% offline para captura inteligente multi-monitor, rolagem contínua com proteção de figuras e tabelas, anotações vetoriais, super-resolução por IA (Vulkan / CPU), limpeza de página e exportação PDF uniforme com numeração e OCR multilíngue.
      </p>
      <div class="cover-pills">
        <span class="cover-pill">Windows 10 / 11 (64 bits)</span>
        <span class="cover-pill">IA Real-ESRGAN Vulkan + CPU libvips</span>
        <span class="cover-pill">PDFium + OpenJPEG (JPX)</span>
        <span class="cover-pill">OCR Tesseract (POR • ENG • SPA)</span>
      </div>
    </div>

    <div class="cover-preview">
      <img src="${s02}" alt="Estúdio Principal do Captura &amp; Upscale Studio" />
    </div>

    <div class="cover-footer">
      <span><strong>© 2026 Márcio Guimarães.</strong> Todos os direitos reservados.</span>
      <span>Documentação Oficial • Edição v1.0.0</span>
    </div>
  </div>

  <!-- ==================== PAGE 2: VISÃO GERAL E SUMÁRIO ==================== -->
  <div class="chapter-header">
    <div class="chapter-label">Introdução</div>
    <h2>Visão Geral, Arquitetura Offline e Sumário</h2>
  </div>
  <p>
    O <strong>Captura &amp; Upscale Studio</strong> foi projetado por <strong>Márcio Guimarães</strong> para oferecer, em um único ambiente desktop nativo e <strong>100% local (sem envio de arquivos para nuvem)</strong>, todo o fluxo editorial necessário para transformar capturas de tela, livros digitais, artigos científicos e PDFs antigos em documentos de altíssima definição e totalmente pesquisáveis.
  </p>

  <div class="grid-2">
    <div class="feature-card">
      <strong>Captura Multi-Monitor e Rolagem Inteligente</strong>
      <p>Suporte simultâneo a múltiplos monitores (horizontais e verticais), auto-detecção de bordas em 2 cliques + roda do mouse, sequência automática e rolagem que preserva quadros, figuras e tabelas inteiras.</p>
    </div>
    <div class="feature-card">
      <strong>Upscaling IA GPU + Limpeza Scanner</strong>
      <p>Super-resolução neural via Real-ESRGAN (Vulkan) com fallback automático para CPU em notebooks, aliada ao filtro Pré-OCR que converte fundos cinzas/amarelados em branco puro (<code>#FFFFFF</code>).</p>
    </div>
    <div class="feature-card">
      <strong>Projetos, PDFium e Modo Mesa de Luz</strong>
      <p>Pastas de projeto com sincronização automática de arquivos, troca em 1 clique por Projetos Recentes, importação nativa de PDFs existentes e visualização panorâmica em grade.</p>
    </div>
    <div class="feature-card">
      <strong>Anotações Snagit, Numeração e OCR</strong>
      <p>Setas, textos, marca-texto, balões e carimbos numerados, recorte uniforme em lote e geração de PDF com numeração configurável (incluindo padrão ABNT) e OCR em Português, Inglês e Espanhol.</p>
    </div>
  </div>

  <div class="toc-box">
    <div class="toc-row"><strong>1. Instalação, Janela Inicial e Gestão de Projetos</strong><span>Pastas &amp; Recentes</span></div>
    <div class="toc-row"><strong>2. Interface Principal, Bandeja Redimensionável e Barra Responsiva</strong><span>Workspace &amp; Menu +Mais</span></div>
    <div class="toc-row"><strong>3. Captura Multi-Monitor, Rolagem Inteligente e Sequência Auto</strong><span>Proteção de Figuras/Tabelas</span></div>
    <div class="toc-row"><strong>4. Importação de PDFs Existentes e Modo Mesa de Luz</strong><span>Grade em Lote</span></div>
    <div class="toc-row"><strong>5. Anotações Vetoriais Estilo Snagit</strong><span>Setas, Textos &amp; Carimbos</span></div>
    <div class="toc-row"><strong>6. Ferramenta de Recorte (Crop) Individual e em Lote</strong><span>Padronização de Margens</span></div>
    <div class="toc-row"><strong>7. Upscaling por IA (Vulkan / CPU) e Limpeza Scanner Pré-OCR</strong><span>Antes / Depois</span></div>
    <div class="toc-row"><strong>8. Exportação PDF, Numeração de Páginas, JPX e OCR Multilíngue</strong><span>Sufixo _ocr</span></div>
    <div class="toc-row"><strong>9. Personalização Visual e Referência Rápida de Atalhos</strong><span>Temas &amp; Teclas</span></div>
    <div class="toc-row"><strong>10. Motores Embarcados, Solução de Problemas e Direitos Autorais</strong><span>Créditos Oficiais</span></div>
  </div>

  <div class="callout">
    <strong>Pacotes de Instalação (100% Autônomos):</strong> utilize o instalador <code>CapturaUpscaleStudio Setup 1.0.0.exe</code> para instalar com atalhos na Área de Trabalho e Menu Iniciar, ou execute diretamente a versão portátil <code>CapturaUpscaleStudio 1.0.0.exe</code> em qualquer computador Windows 10/11 (64 bits) — nenhum pacote extra precisa ser instalado.
  </div>

  <!-- ==================== CAPÍTULO 1: PROJETOS E JANELA INICIAL ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 1</div>
    <h2>Instalação, Janela Inicial e Gestão de Projetos</h2>
  </div>
  <p>
    Ao iniciar o aplicativo, a <strong>Janela Inicial</strong> oferece acesso imediato tanto ao fluxo estruturado por <strong>Projetos</strong> quanto ao modo de <strong>Captura Rápida e Importação</strong>:
  </p>
  <ul>
    <li><strong>Criar Novo Projeto:</strong> defina o <em>Nome do Projeto</em> e escolha a <em>Localização da Pasta</em> no computador. O aplicativo cria a pasta automaticamente e passa a sincronizar todas as páginas capturadas, reordenadas ou melhoradas dentro dela (<code>001_...png</code>, <code>002_...png</code>) em tempo real — <strong>não é necessário clicar em "Salvar Projeto"</strong>.</li>
    <li><strong>Abrir Pasta de Projeto &amp; Projetos Recentes (1 Clique):</strong> recarregue qualquer pasta anterior ou clique diretamente em um dos últimos 8 projetos listados na tela inicial (ou no menu superior <strong>Recentes ▾</strong>) para alternar entre livros e apostilas instantaneamente.</li>
    <li><strong>Preferência de Inicialização:</strong> marque <em>"Não mostrar esta janela inicial ao abrir o aplicativo"</em> (também disponível no ícone de Paleta no topo direito) caso prefira abrir o programa diretamente no palco de edição.</li>
  </ul>

  <div class="figure">
    <div class="figure-frame tall"><img src="${s01}" alt="Janela Inicial e Projetos Recentes" /></div>
    <div class="figcaption">Figura 1 — Janela Inicial com criação de projeto, lista de Projetos Recentes em 1 clique, ações rápidas de captura/importação de PDF e controle de exibição na abertura.</div>
  </div>

  <div class="callout tip">
    <strong>Estabilidade do Editor:</strong> quando você limpa todas as imagens da bandeja (botão <em>Limpar</em>), o aplicativo permanece no palco de edição limpo sem reabrir a janela inicial, permitindo iniciar novas capturas imediatamente.
  </div>

  <!-- ==================== CAPÍTULO 2: INTERFACE E BARRA RESPONSIVA ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 2</div>
    <h2>Interface Principal, Bandeja e Barra Responsiva</h2>
  </div>
  <p>
    A área de trabalho foi desenhada para máxima produtividade tanto em monitores widescreen quanto em monitores verticais ou janelas divididas lado a lado com o leitor de livros/PDFs:
  </p>
  <ul>
    <li><strong>Palco Central e Navegação Rápida:</strong> exibe a página ativa com zoom ajustável (<code>Ajustar</code> a <code>200%</code>), setas circulares flutuantes à esquerda e à direita da página e navegação por teclado usando <code>PgUp</code>, <code>PgDn</code>, <code>←</code> e <code>→</code>.</li>
    <li><strong>Bandeja Inferior Redimensionável e Inserção Sequencial:</strong> arraste a alça horizontal no topo da bandeja para ampliar as miniaturas (duplo clique restaura <code>118 px</code>). Ao selecionar qualquer miniatura, as novas capturas passam a entrar em sequência imediatamente a partir dela; além disso, você pode digitar o número da posição diretamente entre as setas <code>&lt; [N] &gt;</code> para mover páginas rápido.</li>
    <li><strong>Barra Superior Responsiva com Menu <code>+N ▾ Mais</code>:</strong> ao estreitar a janela (até <code>760 px</code>), os botões secundários compactam seus rótulos automaticamente e todas as ferramentas que não couberem na largura atual ficam acessíveis com 1 clique no botão <strong><code>+N ▾ Mais</code></strong>.</li>
  </ul>

  <div class="figure">
    <div class="figure-frame"><img src="${s02}" alt="Interface Principal e Aba Captura" /></div>
    <div class="figcaption">Figura 2 — Visão geral do estúdio com palco central, setas laterais de navegação, bandeja inferior redimensionável e painel lateral de Captura.</div>
  </div>

  <div class="figure">
    <div class="figure-frame"><img src="${s09}" alt="Barra Superior Responsiva com Menu Mais Ferramentas" /></div>
    <div class="figcaption">Figura 3 — Janela estreitada exibindo a compactação inteligente da barra superior e o painel suspenso "+N ▾ Mais" com todas as ferramentas ocultas.</div>
  </div>

  <!-- ==================== CAPÍTULO 3: CAPTURA MULTI-MONITOR, ROLAGEM E SEQUÊNCIA ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 3</div>
    <h2>Modos de Captura Multi-Monitor, Rolagem e Sequência</h2>
  </div>
  <p>
    Na aba <strong>Captura</strong>, cinco sub-abas operam simultaneamente em todos os monitores conectados (horizontais e verticais):
  </p>

  <table style="margin: 6px 0 8px; font-size: 8.5pt;">
    <thead>
      <tr>
        <th style="width: 23%;">Sub-Aba</th>
        <th>Funcionamento e Diferenciais</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>1. Área Livre</strong></td>
        <td>Seleção imediata com 1 clique: arraste livremente sobre qualquer monitor conectado.</td>
      </tr>
      <tr>
        <td><strong>2. Padrão (A4, Carta...)</strong></td>
        <td>Proporção exata (<code>A4</code>, <code>A5</code>, <code>Carta</code>, <code>Ofício</code>, <code>B5</code>, <code>16:9</code>, <code>4:3</code>) com trava de posição (<code>Espaço</code>) para PDFs uniformes.</td>
      </tr>
      <tr>
        <td><strong>3. Fixo (px) + Auto-Detecção</strong></td>
        <td>Em <strong>Auto-detectar Bordas</strong>, o 1º clique contorna a página em verde, a <strong>roda do mouse</strong> expande/reduz a seleção e o 2º clique captura e trava <code>(X, Y)</code> para capturas em série com <code>F9</code>.</td>
      </tr>
      <tr>
        <td><strong>4. Rolagem Inteligente</strong></td>
        <td>Rola até o fim (ou tecla <code>ESC</code>), costura com ~60% de sobreposição verificada e divide em folhas <code>A4</code>/personalizadas protegendo linhas, imagens, quadros sólidos/pontilhados e tabelas ABNT (reduzindo figuras maiores que a folha).</td>
      </tr>
      <tr>
        <td><strong>5. Sequência Auto</strong></td>
        <td>Disparo automático <strong>Por Tempo (s)</strong> ou por <strong>Mudança de Página</strong> (detecta a virada e aguarda estabilização).</td>
      </tr>
    </tbody>
  </table>

  <div class="figure" style="margin: 6px 0 0;">
    <div class="figure-frame medium"><img src="${s03}" alt="Captura por Rolagem com Proteção de Quadros e Figuras" /></div>
    <div class="figcaption">Figura 4 — Captura por Rolagem configurada para fatiamento automático em Folha A4 (margem de 15 mm) preservando quadros pontilhados inteiros.</div>
  </div>

  <!-- ==================== CAPÍTULO 4: IMPORTAÇÃO DE PDF E MESA DE LUZ ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 4</div>
    <h2>Importação Nativa de PDF e Modo Mesa de Luz</h2>
  </div>
  <p>
    Além de capturar a tela, você pode reprocessar documentos PDF já existentes e organizar livros extensos com visão panorâmica:
  </p>
  <ul>
    <li><strong>Importar PDF Existente (Motor PDFium):</strong> clique em <strong>Importar PDF</strong> na barra superior (ou arraste qualquer arquivo <code>.pdf</code> para a janela). Todas as páginas são renderizadas em alta definição diretamente para a bandeja, permitindo cortar bordas escuras em lote, limpar o fundo com Efeito Scanner, aplicar Upscaling 2x/4x e exportar um novo PDF limpo com OCR.</li>
    <li><strong>Modo Mesa de Luz (Grade Completa):</strong> clique em <strong>Mesa de Luz</strong> na barra superior ou na barra de status inferior para transformar o palco em uma mesa de montagem com todas as páginas. Ajuste o tamanho dos cartões (<em>Compacto</em>, <em>Médio</em>, <em>Grande</em>), selecione faixas com <code>Ctrl</code> ou <code>Shift + Clique</code>, arraste para reordenar ou <strong>digite diretamente o número da posição</strong> entre as setas <code>&lt; [N] &gt;</code> do cartão, gire/limpe o fundo em lote e dê <strong>duplo clique</strong> para editar individualmente.</li>
  </ul>

  <div class="figure">
    <div class="figure-frame tall"><img src="${s04}" alt="Modo Mesa de Luz em Grade" /></div>
    <div class="figcaption">Figura 5 — Modo Mesa de Luz exibindo múltiplas páginas simultaneamente com selos de status (2x IA, SCAN, CROP, ANOT), seleção em lote e ações rápidas.</div>
  </div>

  <!-- ==================== CAPÍTULO 5: ANOTAÇÕES SNAGIT ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 5</div>
    <h2>Anotações Vetoriais Estilo Snagit</h2>
  </div>
  <p>
    As ferramentas centrais da barra superior permitem destacar, numerar e comentar qualquer página mantendo nitidez vetorial em 300 DPI (mesmo que você aplique Upscaling ou Limpeza Scanner posteriormente):
  </p>
  <ul>
    <li><strong>Mover (Seleção Vetorial):</strong> move a página com zoom ampliado ou seleciona, arrasta, redimensiona pelas alças e exclui (<code>Delete</code>) qualquer anotação criada.</li>
    <li><strong>Seta e Texto:</strong> setas direcionais com 3 espessuras (<em>Fina</em>, <em>Média</em>, <em>Grossa</em>) e caixas de texto editáveis (duplo clique) em 4 tamanhos (<code>P</code> a <code>GG</code>) com fundo opcional de alto contraste.</li>
    <li><strong>Anotação (Formas):</strong> <em>Marca-texto</em> translúcido para grifar linhas, <em>Retângulo</em>, <em>Elipse</em> e <em>Balão explicativo (Nota / Callout)</em> com cauda apontadora.</li>
    <li><strong>Carimbo:</strong> sequência numérica automática (<code>1, 2, 3...</code>) ideal para tutoriais e revisões técnicas, além de símbolos rápidos (<code>✓</code>, <code>✗</code>, <code>★</code>, <code>!</code>, <code>?</code>, <code>❤</code>).</li>
  </ul>

  <div class="figure">
    <div class="figure-frame tall"><img src="${s05}" alt="Anotações Estilo Snagit" /></div>
    <div class="figcaption">Figura 6 — Página com Marca-texto, Retângulo, Seta direcional, Balão explicativo e Carimbos numerados, acompanhada da barra contextual de propriedades.</div>
  </div>

  <!-- ==================== CAPÍTULO 6: RECORTE EM LOTE ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 6</div>
    <h2>Ferramenta de Recorte (Crop) Individual e em Lote</h2>
  </div>
  <p>
    A ferramenta <strong>Recortar</strong> (aba lateral <strong>Recorte</strong>) foi projetada especialmente para padronizar dezenas de páginas de livros, apostilas ou PDFs importados com precisão milimétrica:
  </p>
  <ul>
    <li><strong>Entrada Exata em Pixels:</strong> defina <code>Largura (px)</code>, <code>Altura (px)</code> e coordenadas <code>X / Y</code>, ou use os presets rápidos <strong>Centralizar</strong>, <strong>Página Inteira</strong>, <strong>A4</strong>, <strong>A5</strong> e <strong>Carta</strong>.</li>
    <li><strong>Quadro Móvel com Dimensão Travada:</strong> marque <em>"Travar Largura × Altura (apenas mover)"</em> para deslizar um gabarito fixo sobre a página sem risco de alterar o tamanho.</li>
    <li><strong>Aplicação em Lote + Histórico Completo:</strong> aplique na <strong>Página Atual</strong>, nas <strong>Selecionadas</strong> ou em <strong>TODAS as Páginas</strong> de uma só vez, com suporte integral a <strong>Desfazer (<code>Ctrl + Z</code>)</strong> e <strong>Refazer (<code>Ctrl + Y</code>)</strong>.</li>
  </ul>

  <div class="figure">
    <div class="figure-frame tall"><img src="${s06}" alt="Ferramenta de Recorte Preciso em Lote" /></div>
    <div class="figcaption">Figura 7 — Quadro azul interativo de recorte posicionado sobre a página com dimensões exatas em pixels e opções de aplicação em lote na barra lateral.</div>
  </div>

  <!-- ==================== CAPÍTULO 7: UPSCALING IA E LIMPEZA SCANNER ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 7</div>
    <h2>Upscaling por IA (GPU / CPU) e Limpeza Scanner Pré-OCR</h2>
  </div>
  <p>
    Na aba <strong>Upscale</strong>, o estúdio combina dois motores complementares para deixar textos pequenos, gráficos e ilustrações com qualidade de impressão editorial:
  </p>
  <ol>
    <li><strong>Motor Híbrido de Super-Resolução (<code>1x</code>, <code>2x</code>, <code>3x</code> e <code>4x</code>):</strong>
      <ul>
        <li><strong>IA Real-ESRGAN (GPU Vulkan):</strong> utiliza sua placa de vídeo localmente com três perfis dedicados — <em>Texto, Apostilas &amp; Interface</em> (preserva geometria das fontes sem deformar letras), <em>Misto (Texto + Fotos/Mapas)</em> e <em>Fotografia &amp; Arte</em>.</li>
        <li><strong>Modo Leve CPU (<code>libvips</code> Lanczos3 + Contrast-Adaptive Sharpening):</strong> acionado automaticamente em notebooks sem GPU Vulkan dedicada (ou quando selecionado manualmente), entregando ampliação nítida em frações de segundo.</li>
      </ul>
    </li>
    <li><strong>Filtro Limpeza de Página / Efeito Scanner (Pré-OCR):</strong> disponível tanto pelo botão rápido <strong>Scanner</strong> na barra superior quanto no cartão dedicado da aba <em>Upscale</em> (ou marcado para rodar automaticamente junto ao Upscaling). Converte fundos acinzentados, creme ou sépia em branco puro (<code>#FFFFFF</code>) nos modos <strong>Manter Cores</strong> (preserva gráficos e destaques coloridos) ou <strong>Preto &amp; Branco</strong>.</li>
  </ol>

  <div class="figure">
    <div class="figure-frame tall"><img src="${s07}" alt="Comparador Antes e Depois do Upscaling IA + Limpeza Scanner" /></div>
    <div class="figcaption">Figura 8 — Comparador deslizante Antes/Depois demonstrando a diferença entre a captura original acinzentada de baixa resolução (esquerda) e o resultado 2x IA + Limpeza Scanner (direita).</div>
  </div>

  <!-- ==================== CAPÍTULO 8: EXPORTAÇÃO PDF, NUMERAÇÃO E OCR ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 8</div>
    <h2>Exportação PDF, Numeração Configurável, JPX e OCR</h2>
  </div>
  <p>
    Na aba <strong>PDF/OCR</strong>, você finaliza o trabalho exportando todas as páginas da bandeja (ou apenas a seleção marcada) em três formatos profissionais:
  </p>
  <ul>
    <li><strong>PDF Único ou PDFs Individuais:</strong> gera páginas uniformes em 300 DPI (pela mediana das capturas ou padronizadas em <code>Folha A4</code>, <code>A5</code>, <code>Carta</code> ou <code>Ofício</code> com margem branca em <code>mm</code>).</li>
    <li><strong>Inserir Número de Página Configurável:</strong> estampa numeração vetorial nítida permitindo escolher <strong>Numerar a partir de</strong> qualquer valor (ex.: iniciar no número <code>47</code> ao capturar o Capítulo 2 de um livro), 6 posições na folha (incluindo <em>Superior Direito — Padrão ABNT</em> e <em>Inferior Centralizado</em>), formatos (<code>47</code>, <code>Pág. 47</code> ou <code>47 / N</code>) e opção para <strong>ocultar o número na 1ª página (capa)</strong>.</li>
    <li><strong>OCR Multilíngue Pesquisável (Português + Inglês + Espanhol):</strong> executa o motor <strong>Tesseract 5</strong> localmente sobre cada página e salva o documento final selecionável e pesquisável com o sufixo configurável (padrão <code>_ocr</code>, ex.: <code>Apostila_ocr.pdf</code>), com opção de manter também a cópia sem OCR.</li>
    <li><strong>Imagens de Alta Resolução (<code>PNG</code>, <code>JPG</code> e <code>JPX</code>):</strong> inclui codificação nativa <strong>JPEG 2000 (<code>.jpx</code>)</strong> via motor OpenJPEG embarcado.</li>
  </ul>

  <div class="figure">
    <div class="figure-frame tall"><img src="${s08}" alt="Aba de Exportação PDF com Numeração ABNT e OCR Multilíngue" /></div>
    <div class="figcaption">Figura 9 — Configuração de exportação em PDF Único A4 com numeração iniciando na página 47 (Superior Direito ABNT) e OCR multilíngue (por + eng + spa) com sufixo _ocr.</div>
  </div>

  <!-- ==================== CAPÍTULO 9: PERSONALIZAÇÃO E ATALHOS ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 9</div>
    <h2>Personalização Visual e Referência Rápida de Atalhos</h2>
  </div>
  <p>
    No canto superior direito, os ícones de <strong>Sol / Lua</strong> e <strong>Paleta</strong> permitem alternar instantaneamente entre <strong>Tema Escuro</strong> e <strong>Tema Claro</strong> e escolher entre 8 cores de destaque predefinidas ou qualquer cor personalizada em tempo real:
  </p>

  <div class="figure">
    <div class="figure-frame medium"><img src="${s10}" alt="Tema Claro com Destaque Esmeralda e Créditos" /></div>
    <div class="figcaption">Figura 10 — Estúdio em Tema Claro com cor de destaque Esmeralda personalizada e painel Aparência e Preferências aberto.</div>
  </div>

  <h3>Referência Rápida de Atalhos</h3>
  <table>
    <thead>
      <tr>
        <th style="width: 28%;">Atalho / Comando</th>
        <th>Ação Executada</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><code>F9</code> <em>(personalizável)</em></td>
        <td>Inicia captura de tela (ou dispara captura instantânea em série quando a posição está travada).</td>
      </tr>
      <tr>
        <td><code>ESC</code></td>
        <td>Finaliza imediatamente uma Captura por Rolagem ou Sequência Automática (ou cancela a seleção na tela).</td>
      </tr>
      <tr>
        <td><code>Roda do Mouse</code> <em>(Auto-detectar)</em></td>
        <td>Após o 1º clique verde na auto-detecção, rolar para frente expande e para trás reduz a borda selecionada.</td>
      </tr>
      <tr>
        <td><code>PgUp</code> / <code>PgDn</code> ou <code>←</code> / <code>→</code></td>
        <td>Navega entre a página anterior e a próxima página no palco de visualização.</td>
      </tr>
      <tr>
        <td><code>Ctrl + V</code> / <code>Ctrl + C</code></td>
        <td>Cola imagem da área de transferência direto para a bandeja / Copia a página ativa em alta resolução.</td>
      </tr>
      <tr>
        <td><code>Ctrl + Z</code> / <code>Ctrl + Y</code></td>
        <td>Desfaz / Refaz recortes, rotações, anotações, limpeza Scanner e Upscaling na página ativa.</td>
      </tr>
      <tr>
        <td><code>Ctrl + A</code> / <code>Delete</code></td>
        <td>Seleciona todas as páginas para ação em lote / Remove as páginas ou anotação selecionada.</td>
      </tr>
    </tbody>
  </table>

  <!-- ==================== CAPÍTULO 10: MOTORES, SOLUÇÃO DE PROBLEMAS E DIREITOS AUTORAIS ==================== -->
  <div class="page-break"></div>
  <div class="chapter-header">
    <div class="chapter-label">Capítulo 10</div>
    <h2>Motores Embarcados, Solução de Problemas e Direitos Autorais</h2>
  </div>
  <p>
    O <strong>Captura &amp; Upscale Studio</strong> empacota cinco subsistemas nativos independentes otimizados para execução local em SSD (com cache automático em unidades virtuais de rede/nuvem):
  </p>

  <table>
    <thead>
      <tr>
        <th style="width: 28%;">Motor Nativo Embarcado</th>
        <th>Papel no Fluxo de Produção</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Real-ESRGAN (<code>ncnn-vulkan</code>)</strong></td>
        <td>Super-resolução por redes neurais convolucionais na GPU (perfis <em>Texto/Apostilas</em> 2x–4x e <em>Fotografia</em>).</td>
      </tr>
      <tr>
        <td><strong>Sharp / <code>libvips</code> C++</strong></td>
        <td>Upscaling rápido multi-core em CPU, recorte em lote, filtro LUT <em>Efeito Scanner</em> e composição vetorial SVG.</td>
      </tr>
      <tr>
        <td><strong>Google PDFium</strong></td>
        <td>Importação e renderização fiel de documentos PDF multipágina diretamente para a bandeja de edição.</td>
      </tr>
      <tr>
        <td><strong>Tesseract OCR 5 (LSTM)</strong></td>
        <td>Reconhecimento óptico offline simultâneo em Português (<code>por</code>), Inglês (<code>eng</code>) e Espanhol (<code>spa</code>).</td>
      </tr>
      <tr>
        <td><strong>OpenJPEG 2.5 &amp; Win32 Helper</strong></td>
        <td>Exportação arquivística JPEG 2000 (<code>.jpx</code>) e controle nativo DPI-aware de rolagem suave multi-monitor.</td>
      </tr>
    </tbody>
  </table>

  <h3>Perguntas Frequentes e Solução de Problemas</h3>
  <table>
    <thead>
      <tr>
        <th style="width: 32%;">Situação</th>
        <th>Solução Recomendada</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>O atalho <code>F9</code> já é usado por outro app</strong></td>
        <td>Na aba <em>Captura → Atalho de Captura</em>, clique no botão de gravação e pressione qualquer tecla (ex.: <code>F8</code>, <code>Ctrl+Shift+S</code>).</td>
      </tr>
      <tr>
        <td><strong>Notebook sem GPU dedicada</strong></td>
        <td>Mantenha o motor de Upscaling em <em>Automático</em> ou <em>Modo Leve CPU</em>: o pipeline <code>libvips</code> roda em qualquer processador.</td>
      </tr>
      <tr>
        <td><strong>Páginas com fundo cinza ou creme</strong></td>
        <td>Ative <em>Clarear fundo junto ao Upscaling</em> ou clique em <em>Scanner</em> antes de exportar para obter papel <code>#FFFFFF</code> puro e OCR preciso.</td>
      </tr>
      <tr>
        <td><strong>Quadros e figuras grandes na rolagem</strong></td>
        <td>Deixe <em>Proteger linhas, figuras, quadros e tabelas</em> marcado: quadros grandes são reduzidos proporcionalmente para caber na folha A4.</td>
      </tr>
    </tbody>
  </table>

  <div class="copyright-box">
    <h3>Direitos Autorais e Créditos Oficiais</h3>
    <p><strong>Captura &amp; Upscale Studio — Versão 1.0.0 (Windows 10 / 11 • 64 bits)</strong></p>
    <p><strong>Autor e Titular dos Direitos Autorais:</strong> © 2026 <strong>Márcio Guimarães</strong>. Todos os direitos reservados.</p>
    <p style="font-size: 8.5pt; color: #cbd5e1; margin-top: 6px;">
      Bibliotecas de código aberto integradas localmente conforme suas respectivas licenças: Electron &amp; React (MIT), Sharp / libvips (Apache-2.0 / LGPL), Real-ESRGAN ncnn-vulkan (BSD-3-Clause), PDFium (Apache-2.0), Tesseract OCR 5 (Apache-2.0), OpenJPEG 2.5 (BSD-2-Clause) e pdf-lib (MIT).
    </p>
  </div>

</body>
</html>`;
}

async function stampEditorialFootersOnPdf(rawPdfBuffer) {
  const pdfDoc = await PDFDocument.load(rawPdfBuffer);
  const pages = pdfDoc.getPages();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const total = pages.length;

  // Skip Page 1 (index 0 = full-bleed cover)
  for (let i = 1; i < total; i++) {
    const page = pages[i];
    const { width } = page.getSize();
    const yLine = 28;
    const yText = 17;

    page.drawLine({
      start: { x: 42, y: yLine },
      end: { x: width - 42, y: yLine },
      thickness: 0.6,
      color: rgb(0.82, 0.85, 0.9),
    });

    const leftText = '© 2026 Márcio Guimarães • Captura & Upscale Studio — Manual Oficial do Usuário';
    const rightText = `Página ${i + 1} de ${total}`;
    const rightW = fontBold.widthOfTextAtSize(rightText, 8.2);

    page.drawText(leftText, {
      x: 42,
      y: yText,
      size: 8.0,
      font,
      color: rgb(0.42, 0.47, 0.55),
    });

    page.drawText(rightText, {
      x: width - 42 - rightW,
      y: yText,
      size: 8.2,
      font: fontBold,
      color: rgb(0.15, 0.25, 0.55),
    });
  }

  return Buffer.from(await pdfDoc.save());
}

app.whenReady().then(async () => {
  const demoWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'captura_manual_demo_'));
  let serverObj = null;

  try {
    const handleLocalMedia = (request) => {
      try {
        const u = new URL(request.url);
        const fp = u.searchParams.get('path');
        if (!fp || !fs.existsSync(fp)) {
          return new Response('Not found', { status: 404 });
        }
        return net.fetch(pathToFileURL(fp).toString());
      } catch {
        return new Response('Bad request', { status: 400 });
      }
    };

    protocol.handle('local-media', handleLocalMedia);
    const isolatedSession = session.fromPartition('temp-manual-studio');
    isolatedSession.protocol.handle('local-media', handleLocalMedia);

    const demoItems = await generateDemoPages(demoWorkDir);

    let mockConfig = {
      mode: 'custom',
      standardPaper: 'A4',
      orientation: 'portrait',
      standardHeightPct: 82,
      lockedStandardWidth: 760,
      lockedStandardHeight: 1075,
      customWidth: 1024,
      customHeight: 1372,
      lockPosition: true,
      lockedX: 140,
      lockedY: 64,
      hotkey: 'F9',
      showSeriesToast: true,
      scrollConfig: {
        sliceMode: 'standard',
        standardPaper: 'A4',
        orientation: 'portrait',
        customWidth: 1240,
        customHeight: 1754,
        marginMm: 15,
        marginColorMode: 'white',
        avoidSplittingLines: true,
        scrollStepNotches: 2,
        scrollSettleMs: 260,
        maxFrames: 160,
      },
      autoSeqConfig: {
        triggerMode: 'page-change',
        intervalSec: 5,
        skipUnchangedInTimer: true,
        delayAfterChangeSec: 1.2,
        changeSensitivity: 'normal',
        captureInitialOnStart: true,
      },
    };

    let mockPrefs = {
      showWelcomeOnStartup: true,
      lastProjectParentDir: 'C:\\Documentos\\Livros_Digitalizados',
      recentProjects: [
        {
          name: 'DSM5_Cap02_Neurodesenvolvimento',
          parentDir: 'C:\\Documentos\\Livros_Digitalizados',
          folderPath: 'C:\\Documentos\\Livros_Digitalizados\\DSM5_Cap02_Neurodesenvolvimento',
          lastOpenedAt: Date.now() - 3600_000,
        },
        {
          name: 'Apostila_Matematica_Quatro_Operacoes',
          parentDir: 'C:\\Documentos\\Livros_Digitalizados',
          folderPath: 'C:\\Documentos\\Livros_Digitalizados\\Apostila_Matematica_Quatro_Operacoes',
          lastOpenedAt: Date.now() - 86400_000,
        },
        {
          name: 'Artigo_Dislexia_Intervencao_ABNT',
          parentDir: 'C:\\Documentos\\Pesquisa_2026',
          folderPath: 'C:\\Documentos\\Pesquisa_2026\\Artigo_Dislexia_Intervencao_ABNT',
          lastOpenedAt: Date.now() - 172800_000,
        },
      ],
    };

    const mockActiveProject = {
      name: 'DSM5_Cap02_Neurodesenvolvimento',
      parentDir: 'C:\\Documentos\\Livros_Digitalizados',
      folderPath: 'C:\\Documentos\\Livros_Digitalizados\\DSM5_Cap02_Neurodesenvolvimento',
    };

    // Mock IPC handlers for deterministic UI screenshots
    ipcMain.handle('system:getCapabilities', async () => ({
      hasVulkanBinary: true,
      hasOpenJpegBinary: true,
      hasTesseractBinary: true,
      hasPdfiumBinary: true,
      gpuName: 'NVIDIA GeForce RTX 3050',
      availableOcrLanguages: ['por', 'eng', 'spa'],
      primaryScreenWidth: 1920,
      primaryScreenHeight: 1080,
      primaryScaleFactor: 1,
    }));
    ipcMain.handle('session:load', async () => ({
      items: demoItems,
      captureConfig: mockConfig,
      activeProject: mockActiveProject,
      preferences: mockPrefs,
    }));
    ipcMain.handle('app:updatePreferences', async (_e, patch) => {
      mockPrefs = { ...mockPrefs, ...patch };
      return mockPrefs;
    });
    ipcMain.handle('capture:updateConfig', async (_e, next) => {
      mockConfig = { ...mockConfig, ...next };
      return { ok: true, hotkeyRegistered: true };
    });
    ipcMain.handle('capture:pauseHotkey', async () => {});
    ipcMain.handle('session:saveItems', async () => true);
    ipcMain.handle('session:setActiveItem', async () => true);
    ipcMain.handle('item:updateAnnotations', async (_e, id, anns) => {
      const found = demoItems.find((x) => x.id === id);
      return found ? { ...found, annotations: anns } : null;
    });

    serverObj = await startDistServer();

    const win = new BrowserWindow({
      width: 1620,
      height: 920,
      show: false,
      frame: false,
      backgroundColor: '#15171a',
      webPreferences: {
        offscreen: true,
        backgroundThrottling: false,
        preload: path.join(ROOT, 'dist-electron', 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        partition: 'temp-manual-studio',
      },
    });

    await win.loadURL(serverObj.url);
    await sleep(1100);

    // Ensure clean dark default theme
    await win.webContents.executeJavaScript(`
      localStorage.clear();
      localStorage.setItem('captura_upscale_theme_v1', JSON.stringify({ mode: 'dark', accent: '#3b82f6' }));
    `);
    await win.reload();
    await sleep(1300);

    // Helper to click buttons or thumbnails inside renderer cleanly
    const clickThumbByIndex = async (idx) => {
      await win.webContents.executeJavaScript(`
        (() => {
          const cards = Array.from(document.querySelectorAll('.thumb-card'));
          if (cards[${idx}]) cards[${idx}].click();
        })();
      `);
      await sleep(450);
    };

    const clickSidebarTab = async (label) => {
      await win.webContents.executeJavaScript(`
        (() => {
          const aside = document.querySelector('aside');
          if (!aside) return;
          const btns = Array.from(aside.querySelectorAll('button'));
          const target = btns.find(b => b.textContent && b.textContent.trim() === '${label}');
          if (target) target.click();
        })();
      `);
      await sleep(380);
    };

    const clickHeaderTool = async (labelSubstring) => {
      await win.webContents.executeJavaScript(`
        (() => {
          const header = document.querySelector('header');
          if (!header) return;
          const btns = Array.from(header.querySelectorAll('button'));
          const target = btns.find(b => b.textContent && b.textContent.includes('${labelSubstring}'));
          if (target) target.click();
        })();
      `);
      await sleep(420);
    };

    // SHOT 01: Startup Welcome Screen + Recent Projects + Copyright
    await captureShot(win, '01-boas-vindas-projetos.png');

    // Close Welcome modal
    await win.webContents.executeJavaScript(`
      (() => {
        const closeBtn = document.querySelector('button[title*="Fechar janela inicial"]');
        if (closeBtn) closeBtn.click();
      })();
    `);
    await sleep(450);

    // SHOT 02: Main Editor + Page 2 (Flowchart) + Capture Fixo (px) Auto-detect
    await clickThumbByIndex(1);
    await clickSidebarTab('Captura');
    await captureShot(win, '02-editor-captura.png');

    // SHOT 03: Scrolling Capture Tab + Page 3 (Dotted Rounded Box "PARA SABER MAIS...")
    await clickThumbByIndex(2);
    await win.webContents.executeJavaScript(`
      (() => {
        const aside = document.querySelector('aside');
        const btn = Array.from(aside.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Rolagem'));
        if (btn) btn.click();
      })();
    `);
    await sleep(450);
    await captureShot(win, '03-captura-rolagem-sequencia.png');

    // SHOT 04: Light Table Grid Mode ("Mesa de Luz") with multi-selection
    await clickHeaderTool('Mesa de Luz');
    await win.webContents.executeJavaScript(`
      (() => {
        // Multi-select checkboxes on cards #1, #2, #4
        const checks = Array.from(document.querySelectorAll('input[type="checkbox"]'));
        if (checks[0] && !checks[0].checked) checks[0].parentElement.click();
        if (checks[1] && !checks[1].checked) checks[1].parentElement.click();
        if (checks[3] && !checks[3].checked) checks[3].parentElement.click();
      })();
    `);
    await sleep(500);
    await captureShot(win, '04-mesa-de-luz.png');

    // Return to single page view -> SHOT 05: Snagit Annotations on Page 5
    await clickHeaderTool('Mover');
    await clickThumbByIndex(4);
    await clickHeaderTool('Anotação');
    await captureShot(win, '05-anotacoes-snagit.png');

    // SHOT 06: Batch Crop Tool on Page 2 (activate via sidebar "Recorte" tab, which also sets activeTool = 'crop'!)
    await clickThumbByIndex(1);
    await clickSidebarTab('Recorte');
    await sleep(350);
    await captureShot(win, '06-recorte-lote.png');

    // SHOT 07: Upscaling AI + Scanner Cleanup + Before/After Split Slider on Page 6
    await clickHeaderTool('Mover');
    await clickThumbByIndex(5);
    await clickSidebarTab('Upscale');
    await win.webContents.executeJavaScript(`
      (() => {
        const aside = document.querySelector('aside');
        const cbs = Array.from(aside.querySelectorAll('input[type="checkbox"]'));
        if (cbs[0] && !cbs[0].checked) cbs[0].click();
      })();
    `);
    await sleep(500);
    await captureShot(win, '07-upscale-scanner.png');

    // SHOT 08: Export PDF + Page Numbering (starting at 47, ABNT Top-Right, "Pág. 47") + Multilingual OCR
    await clickThumbByIndex(3);
    await clickSidebarTab('PDF/OCR');
    await win.webContents.executeJavaScript(`
      (() => {
        const aside = document.querySelector('aside');
        if (!aside) return;
        // Select A4 layout
        const selects = Array.from(aside.querySelectorAll('select'));
        if (selects[0]) {
          selects[0].value = 'A4';
          selects[0].dispatchEvent(new Event('change', { bubbles: true }));
        }
        // Enable "Inserir Número de Página"
        const labels = Array.from(aside.querySelectorAll('label'));
        const numLabel = labels.find(l => l.textContent && l.textContent.includes('Inserir Número de Página'));
        if (numLabel) {
          const cb = numLabel.querySelector('input[type="checkbox"]');
          if (cb && !cb.checked) cb.click();
        }
      })();
    `);
    await sleep(300);
    await win.webContents.executeJavaScript(`
      (() => {
        const aside = document.querySelector('aside');
        if (!aside) return;
        const setInput = (el, val) => {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const numInputs = Array.from(aside.querySelectorAll('input[type="number"]'));
        if (numInputs[0]) setInput(numInputs[0], '15'); // 15mm margin
        if (numInputs[1]) setInput(numInputs[1], '47'); // start at 47
        const selects = Array.from(aside.querySelectorAll('select'));
        if (selects[1]) {
          selects[1].value = 'top-right';
          selects[1].dispatchEvent(new Event('change', { bubbles: true }));
        }
      })();
    `);
    await sleep(250);
    await win.webContents.executeJavaScript(`
      (() => {
        const aside = document.querySelector('aside');
        const fmtBtn = Array.from(aside.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Pág. 47'));
        if (fmtBtn) fmtBtn.click();
        // Scroll sidebar slightly so Page Numbering + Multilingual OCR + _ocr suffix + Export button are all visible!
        const scrollPane = aside.querySelector('div[style*="overflow-y"]');
        if (scrollPane) scrollPane.scrollTop = 210;
      })();
    `);
    await sleep(450);
    await captureShot(win, '08-exportar-pdf-numeracao-ocr.png');

    // SHOT 09: Narrow Responsive Window (960x720) with "+N ▾ Mais" Overflow Dropdown open!
    win.setSize(960, 720);
    await sleep(700);
    await clickHeaderTool('Mais');
    await sleep(450);
    await captureShot(win, '09-barra-responsiva-menu-mais.png');

    // Close "+N ▾ Mais" menu before restoring full studio size for Shot 10!
    await clickHeaderTool('Mais');
    await sleep(250);

    // SHOT 10: Restore 1620x920 + Light Theme + Emerald Accent + Theme Popover showing Copyright!
    win.setSize(1620, 920);
    await sleep(650);
    await clickThumbByIndex(0);
    await clickSidebarTab('Captura');
    await win.webContents.executeJavaScript(`
      (() => {
        // Switch theme via ThemeControl buttons (Sun icon & Palette icon)
        const themeBtn = document.querySelector('button[title*="Mudar para tema claro"]');
        if (themeBtn) themeBtn.click();
        const palBtn = document.querySelector('button[title*="Aparência e preferências"]');
        if (palBtn) palBtn.click();
      })();
    `);
    await sleep(350);
    await win.webContents.executeJavaScript(`
      (() => {
        const emerald = document.querySelector('button[title="Esmeralda"]') || document.querySelector('button[title="Verde"]');
        if (emerald) emerald.click();
      })();
    `);
    await sleep(450);
    await captureShot(win, '10-tema-claro-personalizado.png');

    win.close();

    // Render Editorial HTML -> PDF via Electron printToPDF + vector footers via pdf-lib
    const pdfWin = new BrowserWindow({
      width: 1100,
      height: 1400,
      show: false,
      webPreferences: { offscreen: true },
    });

    const html = buildEditorialManualHtml();
    const tmpHtmlPath = path.join(DOCS_DIR, '_manual_editorial_render.html');
    fs.writeFileSync(tmpHtmlPath, html, 'utf-8');
    await pdfWin.loadFile(tmpHtmlPath);
    await sleep(1200);

    const rawPdf = await pdfWin.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
    fs.unlinkSync(tmpHtmlPath);
    pdfWin.close();

    const finalPdf = await stampEditorialFootersOnPdf(rawPdf);
    const outPdfPath = path.join(DOCS_DIR, 'Manual-Captura-Upscale-Studio.pdf');
    fs.writeFileSync(outPdfPath, finalPdf);
    console.log('[Manual] Successfully generated editorial PDF:', outPdfPath, `(${Math.round(finalPdf.length / 1024)} KB)`);
  } catch (err) {
    console.error('[Manual] Failed:', err);
    process.exitCode = 1;
  } finally {
    if (serverObj) serverObj.server.close();
    fs.rmSync(demoWorkDir, { recursive: true, force: true });
    app.quit();
  }
});
