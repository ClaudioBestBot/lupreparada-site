#!/usr/bin/env node
/**
 * Testes da jornada Maltix. Sobe um servidor local e usa o Chrome do ambiente.
 * Uso: node tools/testar_maltix.mjs
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const PORTA = 8766;
const BASE = `http://127.0.0.1:${PORTA}`;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf"
};

let falhas = 0;
function ok(cond, msg) {
  if (!cond) {
    falhas += 1;
    console.error("FALHOU:", msg);
  } else {
    console.log("ok:", msg);
  }
}

function servir() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, BASE);
        let caminho = decodeURIComponent(url.pathname);
        if (caminho === "/") caminho = "/index.html";
        const arquivo = normalize(join(RAIZ, caminho));
        if (!arquivo.startsWith(RAIZ)) {
          res.writeHead(403);
          res.end();
          return;
        }
        const info = await stat(arquivo);
        if (!info.isFile()) throw new Error("nao arquivo");
        const corpo = await readFile(arquivo);
        res.writeHead(200, { "Content-Type": MIME[extname(arquivo)] || "application/octet-stream" });
        res.end(corpo);
      } catch {
        res.writeHead(404);
        res.end("nao encontrado");
      }
    });
    server.listen(PORTA, "127.0.0.1", () => resolve(server));
  });
}

async function carregarPlaywright() {
  try {
    const local = await import("playwright");
    return local.chromium ? local : local.default;
  } catch {
    const npx = spawn("npm", ["install", "--no-fund", "--no-audit", "--prefix", "/tmp/maltix-pw", "playwright"], {
      stdio: "inherit"
    });
    const codigo = await new Promise((res) => npx.on("exit", res));
    if (codigo !== 0) throw new Error("não foi possível instalar o playwright");
    const remoto = await import("/tmp/maltix-pw/node_modules/playwright/index.js");
    return remoto.chromium ? remoto : remoto.default;
  }
}

function percursos(dados) {
  const porId = Object.fromEntries(dados.telas.map((t) => [t.id, t]));
  const saida = [];
  function andar(id, caminho, vistos) {
    const tela = porId[id];
    if (!tela) return;
    if (!tela.opcoes.length) {
      saida.push(caminho.concat([{ id, rotulo: null }]));
      return;
    }
    for (const op of tela.opcoes) {
      if (vistos.has(op.destino)) continue;
      const prox = new Set(vistos);
      prox.add(id);
      andar(op.destino, caminho.concat([{ id, rotulo: op.rotulo }]), prox);
    }
  }
  for (const ep of Object.keys(dados.entradas).sort()) {
    andar(dados.entradas[ep], [], new Set());
  }
  return { porId, lista: saida };
}

async function main() {
  const dados = JSON.parse(await readFile(join(RAIZ, "maltix/maltix-roteiro.v1.json"), "utf8"));
  const grafo = percursos(dados);
  ok(grafo.lista.length === 32, "o JSON tem 32 percursos");

  const server = await servir();
  const pw = await carregarPlaywright();
  const browser = await pw.chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/local/bin/google-chrome",
    args: ["--no-sandbox", "--disable-gpu"]
  });

  try {
    const contexto = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pagina = await contexto.newPage();
    const externos = [];
    pagina.on("request", (req) => {
      const u = req.url();
      if (!u.startsWith(BASE) && !u.startsWith("data:") && !u.startsWith("blob:")) externos.push(u);
    });

    await pagina.goto(`${BASE}/maltix.html?ep=01`, { waitUntil: "networkidle" });
    ok(await pagina.locator("#texto-tela").textContent().then((t) => t.includes("valor total")), "?ep=01 mostra o valor total");
    ok(await pagina.getByRole("button", { name: "Prefiro parar por aqui" }).isVisible(), "episódio 1 oferece pausa");
    ok(await pagina.locator("#moeda").isHidden(), "a moeda não aparece no início");
    ok(await pagina.locator("#acoes-finais").isHidden(), "botões da tela final ocultos no início");
    ok(await pagina.locator("#btn-voltar").isVisible(), "Voltar visível");
    ok(await pagina.locator("#btn-episodios").isVisible(), "Ver os episódios visível");

    await pagina.getByRole("button", { name: "Vou abrir a fatura" }).click();
    ok(await pagina.locator("#moeda").isHidden(), "a moeda não aparece antes da confirmação");
    await pagina.getByRole("button", { name: "Encontrei o total na minha fatura" }).click();
    ok(await pagina.locator("#moeda").isVisible(), "a moeda aparece na tela coragem");
    ok((await pagina.locator("#moeda-nome").textContent()) === "Moeda Coragem: Dei o primeiro passo para organizar minhas contas", "texto da Moeda Coragem");
    ok(!(await pagina.locator("body").innerText()).includes("Enfrentei minhas contas"), "nome antigo da moeda não aparece na tela da moeda");
    ok((await pagina.locator("#moeda-aviso").textContent()).includes("Moeda simbólica"), "aviso de moeda simbólica");
    ok(await pagina.getByRole("link", { name: "Calculadora da família" }).isVisible(), "tela final oferece a calculadora");
    const guiaFinal = pagina.locator("#btn-guia-final");
    ok(await guiaFinal.isVisible(), "tela da moeda oferece o guia do Maltix");
    ok((await guiaFinal.getAttribute("download")) === "maltix-contas-em-ordem-guia-da-familia.pdf", "guia da moeda usa download");
    ok((await guiaFinal.getAttribute("href")) === "downloads/maltix-contas-em-ordem-guia-da-familia.pdf", "guia aponta para o PDF local");
    ok((await guiaFinal.textContent()).includes("~1 MB"), "botão mostra o tamanho do guia");

    await pagina.goto(`${BASE}/maltix.html?ep=01`, { waitUntil: "networkidle" });
    await pagina.getByRole("button", { name: "Vou abrir a fatura" }).click();
    await pagina.locator("#btn-voltar").click();
    ok((await pagina.locator("#texto-tela").textContent()).includes("valor total"), "Voltar retorna à tela anterior");
    await pagina.locator("#btn-episodios").click();
    ok(await pagina.locator("#menu").isVisible(), "Ver os episódios abre o menu");
    ok((await pagina.locator("#lista-episodios a").count()) === 10, "menu com 10 episódios");
    const guiaMenu = pagina.locator("#menu").getByRole("link", { name: /Baixar guia do Maltix/ });
    ok(await guiaMenu.isVisible(), "menu oferece o guia do Maltix");
    ok((await guiaMenu.getAttribute("download")) === "maltix-contas-em-ordem-guia-da-familia.pdf", "guia do menu usa download");
    const pdf = await pagina.request.get(`${BASE}/downloads/maltix-contas-em-ordem-guia-da-familia.pdf`);
    ok(pdf.ok(), "PDF do guia responde no mesmo site");
    const pdfBytes = await pdf.body();
    ok(pdfBytes.subarray(0, 5).toString() === "%PDF-", "arquivo baixado é PDF");
    const { createHash } = await import("node:crypto");
    ok(createHash("md5").update(pdfBytes).digest("hex") === "5f54943f0b9d5beb43f5f99976aab7e3", "MD5 do PDF do guia confere");

    for (const ep of ["02", "03", "04", "05", "06", "07", "08", "09", "10"]) {
      await pagina.goto(`${BASE}/maltix.html?ep=${ep}`, { waitUntil: "networkidle" });
      const entrada = dados.entradas[ep];
      const texto = dados.telas.find((t) => t.id === entrada).texto;
      ok((await pagina.locator("#texto-tela").textContent()) === texto, `?ep=${ep} abre ${entrada}`);
    }

    for (const q of ["", "?ep=1", "?ep=00", "?ep=11", "?ep=abc"]) {
      await pagina.goto(`${BASE}/maltix.html${q}`, { waitUntil: "networkidle" });
      ok(await pagina.locator("#menu").isVisible(), `menu para ${q || "sem ep"}`);
      ok((await pagina.locator("#lista-episodios a").count()) === 10, `10 episódios para ${q || "sem ep"}`);
      ok(await pagina.locator("#status").isHidden(), `sem erro técnico em ${q || "sem ep"}`);
    }

    await pagina.goto(`${BASE}/maltix.html?ep=03`, { waitUntil: "networkidle" });
    await pagina.getByRole("button", { name: "Sim, há risco imediato" }).click();
    const urgente = await pagina.locator("#conversa").innerText();
    ok(!/outro dia|outra data|escolha um dia|quando quiser|no seu ritmo/i.test(urgente), "tela urgente sem convite para outro dia");

    await pagina.goto(`${BASE}/maltix.html?ep=01`, { waitUntil: "networkidle" });
    const rodape = await pagina.locator("footer").innerText();
    ok(rodape.includes("29/12/2026"), "rodapé com data de consulta");
    ok(rodape.includes("Conteúdo educativo. Não substitui orientação financeira ou jurídica individual."), "aviso educativo no rodapé");
    ok(rodape.includes("Banco Central do Brasil"), "fonte no rodapé");

    const home = await contexto.newPage();
    await home.goto(`${BASE}/index.html`, { waitUntil: "networkidle" });
    const htmlHome = await home.content();
    for (const trecho of [
      "Preparado, não apavorado.",
      "Começar pelo Kit 72h",
      "Kit 72h",
      "Calculadora",
      "Dicas da Lu",
      "Guia gratuito",
      "Checklist grátis do kit de 72 horas",
      "Material educativo."
    ]) {
      ok(htmlHome.includes(trecho), `home preserva: ${trecho}`);
    }
    ok(htmlHome.includes("Converse com o Maltix"), "home tem o card do Maltix");
    ok(htmlHome.includes("Inclui calculadora da família."), "card menciona a calculadora");
    ok((await home.locator("a.card-maltix").getAttribute("href")) === "maltix.html", "card leva a maltix.html");
    ok((await home.locator("a.card-maltix").count()) === 1, "home tem um único card do Maltix");
    ok((await home.locator("nav a").count()) === 5, "menu do topo sem item novo");
    ok(!/moeda f[ií]sica|contador|analytics/i.test(htmlHome), "home sem contador nem promessa de moeda física");

    const kit = await contexto.newPage();
    await kit.goto(`${BASE}/calculadora.html`, { waitUntil: "networkidle" });
    ok((await kit.locator("h1").textContent()) === "Calculadora do Kit 72h", "calculadora do kit preservada");
    ok(await kit.locator("#calculator-form.calculator").count() === 1, "painel do kit intacto");
    await kit.getByRole("button", { name: "Calcular" }).click();
    ok((await kit.locator("#water-result").textContent()).includes("litros"), "cálculo do kit continua funcionando");

    await pagina.goto(`${BASE}/maltix.html?calc=1`, { waitUntil: "networkidle" });
    ok(await pagina.locator("#calculadora").isVisible(), "?calc=1 abre a calculadora");
    ok((await pagina.locator("#aviso-calc").textContent()).includes("Os números ficam só no seu aparelho"), "aviso da calculadora");
    ok((await pagina.locator("#calc-renda").getAttribute("inputmode")) === "decimal", "inputmode decimal");
    ok(await pagina.locator("#form-calc.calculator").count() === 1, "reusa o painel .calculator");
    ok(await pagina.locator("#form-calc .fields .field").count() === 3, "reusa os campos .field");
    ok(await pagina.locator("#resultado-calc.results").count() === 1, "reusa o card .results");
    await pagina.fill("#calc-renda", "3000");
    await pagina.fill("#calc-gastos", "2300");
    await pagina.fill("#calc-dividas", "450");
    await pagina.getByRole("button", { name: "Calcular" }).click();
    ok(await pagina.locator("#resultado-calc").isVisible(), "resultado aparece depois de Calcular");
    ok((await pagina.locator("#resultado-tipo").textContent()) === "Sobra:", "calculadora mostra Sobra:");
    ok((await pagina.locator("#resultado-valor").textContent()) === "R$ 250,00", "valor da sobra no output");
    ok((await pagina.locator("#resultado-msg").textContent()) === "🐾 Pelos valores que você informou, existe uma sobra. Antes de assumir um novo compromisso, vamos lembrar das despesas eventuais e reservar uma margem para imprevistos?", "mensagem de sobra");
    ok(await pagina.locator("#resultado-parcial").isHidden(), "sobra completa sem nota parcial");
    await pagina.fill("#calc-dividas", "700");
    await pagina.getByRole("button", { name: "Calcular" }).click();
    ok((await pagina.locator("#resultado-tipo").textContent()) === "Saldo:", "3000-2300-700 = equilíbrio");
    ok((await pagina.locator("#resultado-msg").textContent()).includes("não há folga nos gastos registrados"), "mensagem de equilíbrio");
    await pagina.fill("#calc-dividas", "750");
    await pagina.getByRole("button", { name: "Calcular" }).click();
    ok((await pagina.locator("#resultado-tipo").textContent()) === "Falta:", "calculadora mostra Falta:");
    ok((await pagina.locator("#resultado-valor").textContent()) === "R$ 50,00", "falta de R$ 50,00");
    ok((await pagina.locator("#resultado-msg").textContent()) === "🐾 Encontrar uma diferença negativa pode assustar, mas agora temos um ponto de partida. Vamos organizar uma coisa de cada vez?", "mensagem de falta");
    ok(await pagina.locator("#resultado-link a").isVisible(), "falta oferece o episódio 1");
    await pagina.fill("#calc-renda", "3000");
    await pagina.fill("#calc-gastos", "2300");
    await pagina.fill("#calc-dividas", "");
    await pagina.getByRole("button", { name: "Calcular" }).click();
    ok(await pagina.locator("#resultado-parcial").isVisible(), "parcial mostra a nota");
    ok((await pagina.locator("#resultado-parcial").textContent()) === "Estimativa parcial. Faltam valores para saber quanto sobra ou falta.", "nota de estimativa parcial");
    ok(await pagina.locator("#resultado-totais").isHidden(), "parcial não mostra sobra nem falta");
    ok((await pagina.locator("#resultado-msg").textContent()) === "", "parcial sem mensagem de sobra ou falta");
    await pagina.fill("#calc-dividas", "0");
    await pagina.getByRole("button", { name: "Calcular" }).click();
    ok((await pagina.locator("#resultado-tipo").textContent()) === "Sobra:", "parcelas 0 explícito = resultado completo");
    ok((await pagina.locator("#resultado-valor").textContent()) === "R$ 700,00", "zero digitado dá sobra de R$ 700,00");
    await pagina.fill("#calc-renda", "");
    await pagina.fill("#calc-gastos", "");
    await pagina.fill("#calc-dividas", "");
    await pagina.getByRole("button", { name: "Calcular" }).click();
    ok(await pagina.locator("#resultado-calc").isHidden(), "todos vazios não mostram resultado");
    ok(await pagina.locator("#calc-pedido").isVisible(), "todos vazios pedem preenchimento");
    ok((await pagina.locator("#calc-pedido").textContent()).includes("Preencha os valores"), "pedido de preenchimento junto da calculadora");
    await pagina.fill("#calc-renda", "3000");
    await pagina.fill("#calc-gastos", "2300");
    await pagina.fill("#calc-dividas", "450");
    await pagina.getByRole("button", { name: "Calcular" }).click();
    await pagina.locator("#btn-limpar-calc").click();
    ok((await pagina.inputValue("#calc-renda")) === "", "Limpar esvazia os campos");
    ok(await pagina.locator("#resultado-calc").isHidden(), "Limpar apaga o resultado");
    await pagina.fill("#calc-renda", "1000");
    await pagina.reload({ waitUntil: "networkidle" });
    ok((await pagina.inputValue("#calc-renda")) === "", "valores somem ao recarregar");
    const guardado = await pagina.evaluate(() => ({
      local: { ...localStorage },
      session: { ...sessionStorage },
      cookie: document.cookie
    }));
    ok(Object.keys(guardado.local).length === 0 && Object.keys(guardado.session).length === 0 && !guardado.cookie, "nada guardado no aparelho");

    await pagina.goto(`${BASE}/maltix.html`, { waitUntil: "networkidle" });
    await pagina.getByRole("link", { name: "Calculadora da família" }).click();
    await pagina.locator("#calculadora").waitFor({ state: "visible" });
    ok(await pagina.locator("#calculadora").isVisible(), "menu abre a calculadora");

    for (const largura of [320, 390]) {
      await pagina.setViewportSize({ width: largura, height: 844 });
      for (const url of [`${BASE}/index.html`, `${BASE}/maltix.html`, `${BASE}/maltix.html?ep=01`, `${BASE}/maltix.html?calc=1`]) {
        await pagina.goto(url, { waitUntil: "networkidle" });
        const overflow = await pagina.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
        ok(!overflow, `sem rolagem horizontal em ${largura}px: ${url.replace(BASE, "")}`);
        if (!url.endsWith("/index.html")) {
          const baixos = await pagina.evaluate(() => {
            const alvos = [...document.querySelectorAll("a, button, input")].filter((el) => {
              const s = getComputedStyle(el);
              return s.display !== "none" && s.visibility !== "hidden" && el.offsetParent !== null;
            });
            return alvos.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent.trim() || el.id || el.tagName);
          });
          ok(baixos.length === 0, `alvos >= 44px em ${largura}px (${url.replace(BASE, "")}): ${baixos.join(", ")}`);
        } else {
          const card = await pagina.locator("a.card-maltix").boundingBox();
          ok(card && card.height >= 44, `card do Maltix com alvo >= 44px em ${largura}px`);
        }
      }
    }

    const paginaFalha = await contexto.newPage();
    await paginaFalha.route("**/maltix-roteiro.v1.json", (route) => route.fulfill({ status: 500, body: "erro" }));
    await paginaFalha.goto(`${BASE}/maltix.html?ep=01`, { waitUntil: "networkidle" });
    ok(await paginaFalha.locator("#preparacao").isVisible(), "JSON indisponível mostra mensagem calma");
    ok(!(await paginaFalha.locator("body").innerText()).includes("500"), "sem erro técnico na tela");

    const paginaRuim = await contexto.newPage();
    await paginaRuim.route("**/maltix-roteiro.v1.json", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{\"versao\":\"1\"}"
    }));
    await paginaRuim.goto(`${BASE}/maltix.html`, { waitUntil: "networkidle" });
    ok(await paginaRuim.locator("#preparacao").isVisible(), "JSON inválido não quebra a página");

    const paginaXss = await contexto.newPage();
    const adulterado = JSON.parse(JSON.stringify(dados));
    adulterado.telas[0].texto = "<script>window.XSS=1</script><img src=x onerror=window.XSS=2>";
    await paginaXss.route("**/maltix-roteiro.v1.json", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(adulterado)
    }));
    await paginaXss.goto(`${BASE}/maltix.html?ep=01`, { waitUntil: "networkidle" });
    const textoXss = await paginaXss.locator("#texto-tela").textContent();
    ok(textoXss.includes("<script>window.XSS=1</script>"), "texto perigoso aparece literal");
    ok(await paginaXss.evaluate(() => window.XSS === undefined), "HTML do JSON não executa");

    let percorridos = 0;
    for (const caminho of grafo.lista) {
      const inicio = grafo.porId[caminho[0].id];
      await pagina.goto(`${BASE}/maltix.html?ep=${inicio.episodio}`, { waitUntil: "networkidle" });
      for (let i = 0; i < caminho.length - 1; i++) {
        await pagina.getByRole("button", { name: caminho[i].rotulo, exact: true }).click();
      }
      const fim = caminho[caminho.length - 1].id;
      const textoFim = grafo.porId[fim].texto;
      const visto = await pagina.locator("#texto-tela").textContent();
      if (visto === textoFim) percorridos += 1;
      else {
        falhas += 1;
        console.error("FALHOU percurso até", fim, "viu", visto);
      }
    }
    ok(percorridos === 32, `32 percursos percorridos (${percorridos})`);

    for (const url of [`${BASE}/index.html`, `${BASE}/maltix.html`, `${BASE}/maltix.html?ep=01`, `${BASE}/maltix.html?calc=1`]) {
      await pagina.goto(url, { waitUntil: "networkidle" });
      ok(!(await pagina.locator("body").innerText()).includes("Enfrentei minhas contas"), `nome antigo ausente em ${url.replace(BASE, "")}`);
    }
    await pagina.goto(`${BASE}/maltix.html?ep=01`, { waitUntil: "networkidle" });
    await pagina.getByRole("button", { name: "Vou abrir a fatura" }).click();
    await pagina.getByRole("button", { name: "Encontrei o total na minha fatura" }).click();
    const telaMoeda = await pagina.locator("body").innerText();
    ok(telaMoeda.includes("Moeda Coragem: Dei o primeiro passo para organizar minhas contas"), "tela da moeda usa o nome oficial");
    ok(telaMoeda.includes("Moeda simbólica"), "aviso de moeda simbólica permanece");
    ok(!telaMoeda.includes("Enfrentei minhas contas"), "nome antigo ausente na tela da moeda");

    const publicos = ["index.html", "maltix.html", "maltix.js", "maltix-calc.js", "maltix.css"];
    for (const arq of publicos) {
      const txt = await readFile(join(RAIZ, arq), "utf8");
      ok(!/gênio|genio|genie|coruja|aixquiron|\bniko\b|campanha|finance genie/i.test(txt), `sem nomes reservados em ${arq}`);
      ok(!/google-analytics|gtag\(|facebook\.net|hotjar|localStorage|sessionStorage|document\.cookie/i.test(txt), `sem rastreamento em ${arq}`);
      ok(!/moeda f[ií]sica|você ganhou dinheiro|prêmio em dinheiro/i.test(txt), `sem promessa de moeda física em ${arq}`);
    }

    ok(externos.length === 0, "nenhuma requisição a outro domínio: " + externos.join(", "));
  } finally {
    await browser.close();
    server.close();
  }

  if (falhas) {
    console.error(falhas + " falha(s).");
    process.exit(1);
  }
  console.log("Todos os testes da jornada passaram.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
