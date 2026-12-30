(function () {
  "use strict";

  var JSON_URL = "maltix/maltix-roteiro.v1.json";
  var AVISO_FIXO = "Conteúdo educativo. Não substitui orientação financeira ou jurídica individual.";
  var AVISO_MOEDA = "Moeda simbólica: marca uma conquista e não representa dinheiro, prêmio nem sorteio.";
  var TEXTO_MOEDA_EP1 = "Moeda Coragem: Dei o primeiro passo para organizar minhas contas";
  var EPS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"];

  var dados = null;
  var porId = {};
  var historico = [];
  var telaAtual = null;
  var episodioAberto = null;
  var modo = "carregando";

  var els = {
    subtitulo: document.getElementById("subtitulo"),
    tituloJornada: document.getElementById("titulo-jornada"),
    status: document.getElementById("status"),
    menu: document.getElementById("menu"),
    listaEpisodios: document.getElementById("lista-episodios"),
    conversa: document.getElementById("conversa"),
    kicker: document.getElementById("episodio-kicker"),
    tituloEpisodio: document.getElementById("titulo-episodio"),
    texto: document.getElementById("texto-tela"),
    opcoes: document.getElementById("opcoes"),
    moeda: document.getElementById("moeda"),
    moedaArte: document.getElementById("moeda-arte"),
    moedaNome: document.getElementById("moeda-nome"),
    moedaAviso: document.getElementById("moeda-aviso"),
    acoesFinais: document.getElementById("acoes-finais"),
    btnGuiaFinal: document.getElementById("btn-guia-final"),
    preparacao: document.getElementById("preparacao"),
    calculadora: document.getElementById("calculadora"),
    formCalc: document.getElementById("form-calc"),
    calcRenda: document.getElementById("calc-renda"),
    calcGastos: document.getElementById("calc-gastos"),
    calcDividas: document.getElementById("calc-dividas"),
    btnLimparCalc: document.getElementById("btn-limpar-calc"),
    calcPedido: document.getElementById("calc-pedido"),
    resultadoCalc: document.getElementById("resultado-calc"),
    resultadoTotais: document.getElementById("resultado-totais"),
    resultadoTipo: document.getElementById("resultado-tipo"),
    resultadoValor: document.getElementById("resultado-valor"),
    resultadoMsg: document.getElementById("resultado-msg"),
    resultadoParcial: document.getElementById("resultado-parcial"),
    resultadoLink: document.getElementById("resultado-link"),
    anuncio: document.getElementById("anuncio"),
    controles: document.getElementById("controles"),
    btnVoltar: document.getElementById("btn-voltar"),
    btnEpisodios: document.getElementById("btn-episodios"),
    btnOutroCaminho: document.getElementById("btn-outro-caminho"),
    fontes: document.getElementById("fontes"),
    listaFontes: document.getElementById("lista-fontes"),
    aviso: document.getElementById("aviso-educativo"),
    avatarFalaImg: document.getElementById("avatar-fala-img"),
    avatarFalaWebp: document.getElementById("avatar-fala-webp")
  };

  function codigoEpisodio() {
    var ep = new URLSearchParams(window.location.search).get("ep");
    if (!ep || !/^(0[1-9]|10)$/.test(ep)) return null;
    return ep;
  }

  function pediuCalculadora() {
    return new URLSearchParams(window.location.search).get("calc") === "1";
  }

  function formatoMinimo(json) {
    if (!json || typeof json !== "object") return false;
    if (!json.entradas || typeof json.entradas !== "object") return false;
    if (!Array.isArray(json.telas) || json.telas.length === 0) return false;
    for (var i = 0; i < json.telas.length; i++) {
      var t = json.telas[i];
      if (!t || typeof t !== "object") return false;
      if (typeof t.id !== "string" || !t.id) return false;
      if (typeof t.texto !== "string") return false;
      if (!Array.isArray(t.opcoes)) return false;
    }
    return true;
  }

  function indexar() {
    porId = {};
    for (var i = 0; i < dados.telas.length; i++) {
      porId[dados.telas[i].id] = dados.telas[i];
    }
  }

  function entradaValida(ep) {
    if (!ep || !dados || !dados.entradas) return false;
    var id = dados.entradas[ep];
    return typeof id === "string" && !!porId[id];
  }

  function limpar(no) {
    while (no.firstChild) no.removeChild(no.firstChild);
  }

  function mostrarStatus(texto) {
    if (!texto) {
      els.status.hidden = true;
      els.status.textContent = "";
      return;
    }
    els.status.hidden = false;
    els.status.textContent = texto;
  }

  function anunciar(texto) {
    els.anuncio.textContent = "";
    window.setTimeout(function () {
      els.anuncio.textContent = texto;
    }, 20);
  }

  function esconderTudo() {
    els.menu.hidden = true;
    els.conversa.hidden = true;
    els.preparacao.hidden = true;
    els.calculadora.hidden = true;
    els.fontes.hidden = true;
    limpar(els.listaFontes);
  }

  function avisoRodape() {
    var texto = AVISO_FIXO;
    if (dados && typeof dados.aviso === "string" && dados.aviso.indexOf(AVISO_FIXO) !== -1) {
      texto = dados.aviso;
    }
    els.aviso.textContent = texto;
  }

  function formatarData(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return iso || "";
    return m[3] + "/" + m[2] + "/" + m[1];
  }

  function fontesDoEpisodio(ep) {
    var vistas = {};
    var lista = [];
    if (!dados || !Array.isArray(dados.telas)) return lista;
    for (var i = 0; i < dados.telas.length; i++) {
      var tela = dados.telas[i];
      if (tela.episodio !== ep || !Array.isArray(tela.fontes)) continue;
      for (var j = 0; j < tela.fontes.length; j++) {
        var f = tela.fontes[j];
        if (!f || typeof f !== "object") continue;
        var chave = [f.orgao || "", f.titulo || "", f.url || "", f.data_consulta || "", f.periodo || ""].join("|");
        if (vistas[chave]) continue;
        vistas[chave] = true;
        lista.push(f);
      }
    }
    return lista;
  }

  function renderFontes(ep) {
    limpar(els.listaFontes);
    if (!ep) {
      els.fontes.hidden = true;
      return;
    }
    var lista = fontesDoEpisodio(ep);
    if (!lista.length) {
      els.fontes.hidden = true;
      return;
    }
    for (var i = 0; i < lista.length; i++) {
      var f = lista[i];
      var li = document.createElement("li");
      var orgao = document.createElement("strong");
      orgao.textContent = f.orgao || "";
      li.appendChild(orgao);
      li.appendChild(document.createTextNode(" · "));
      if (typeof f.url === "string" && f.url.indexOf("https://") === 0) {
        var a = document.createElement("a");
        a.href = f.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = f.titulo || f.url;
        li.appendChild(a);
      } else {
        li.appendChild(document.createTextNode(f.titulo || ""));
      }
      var meta = "Consulta em " + formatarData(f.data_consulta);
      if (typeof f.periodo === "string" && f.periodo.trim()) {
        meta += " · Período: " + f.periodo.trim();
      }
      li.appendChild(document.createTextNode(" · " + meta));
      els.listaFontes.appendChild(li);
    }
    els.fontes.hidden = false;
  }

  function atualizarAvatar(finalizada) {
    if (finalizada) {
      els.avatarFalaWebp.srcset = "assets/maltix/maltix-corpo-512.webp";
      els.avatarFalaImg.src = "assets/maltix/maltix-corpo-512.png";
      els.avatarFalaImg.width = 96;
      els.avatarFalaImg.height = 96;
      els.avatarFalaImg.alt = "Maltix de corpo inteiro, robô roxo e branco";
    } else {
      els.avatarFalaWebp.srcset = "assets/maltix/maltix-rosto-256.webp";
      els.avatarFalaImg.src = "assets/maltix/maltix-rosto-256.png";
      els.avatarFalaImg.width = 72;
      els.avatarFalaImg.height = 72;
      els.avatarFalaImg.alt = "Maltix, robô roxo e branco";
    }
  }

  function lerMoeda(moeda) {
    if (moeda == null) return null;
    if (typeof moeda === "string") {
      var nome = moeda.trim();
      if (!nome) return null;
      return { nome: nome, conquista: "", bruto: nome };
    }
    if (typeof moeda === "object") {
      var n = "";
      var campos = ["nome", "titulo", "rotulo", "id"];
      for (var i = 0; i < campos.length; i++) {
        if (typeof moeda[campos[i]] === "string" && moeda[campos[i]].trim()) {
          n = moeda[campos[i]].trim();
          break;
        }
      }
      var c = "";
      if (typeof moeda.conquista === "string") c = moeda.conquista.trim();
      if (!n && !c) return null;
      return { nome: n, conquista: c, bruto: n || c };
    }
    return null;
  }

  function textoDaMoeda(info, tela) {
    var junto = ((info.nome || "") + " " + (info.conquista || "") + " " + (info.bruto || "")).toLowerCase();
    if (tela.episodio === "01" && junto.indexOf("coragem") !== -1) {
      return TEXTO_MOEDA_EP1;
    }
    if (info.nome && info.conquista) return "Moeda " + info.nome + ": " + info.conquista;
    if (info.conquista) return info.conquista;
    if (info.nome) return info.nome;
    return info.bruto;
  }

  function temArteCoragem(info, tela) {
    var junto = ((info.nome || "") + " " + (info.conquista || "") + " " + (info.bruto || "")).toLowerCase();
    return tela.episodio === "01" && junto.indexOf("coragem") !== -1;
  }

  function telaFinal(tela) {
    return !tela.opcoes || tela.opcoes.length === 0;
  }

  function renderMoeda(tela) {
    var info = telaFinal(tela) ? lerMoeda(tela.moeda) : null;
    if (!info) {
      els.moeda.hidden = true;
      els.moedaArte.hidden = true;
      els.moedaNome.textContent = "";
      if (els.btnGuiaFinal) els.btnGuiaFinal.hidden = true;
      return;
    }
    els.moedaNome.textContent = textoDaMoeda(info, tela);
    els.moedaAviso.textContent = AVISO_MOEDA;
    els.moedaArte.hidden = !temArteCoragem(info, tela);
    els.moeda.hidden = false;
    if (els.btnGuiaFinal) els.btnGuiaFinal.hidden = false;
  }

  function renderOpcoes(tela) {
    limpar(els.opcoes);
    if (telaFinal(tela)) {
      els.opcoes.hidden = true;
      els.acoesFinais.hidden = false;
      return;
    }
    els.acoesFinais.hidden = true;
    els.opcoes.hidden = false;
    for (var i = 0; i < tela.opcoes.length; i++) {
      (function (opcao) {
        if (!opcao || typeof opcao.rotulo !== "string" || typeof opcao.destino !== "string") return;
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "opcao";
        btn.textContent = opcao.rotulo;
        btn.addEventListener("click", function () {
          abrirTela(opcao.destino, true);
        });
        els.opcoes.appendChild(btn);
      })(tela.opcoes[i]);
    }
  }

  function tituloDoEpisodio(ep) {
    if (dados && dados.titulos && typeof dados.titulos[ep] === "string" && dados.titulos[ep]) {
      return dados.titulos[ep];
    }
    return "Episódio " + ep;
  }

  function renderTela(tela) {
    modo = "conversa";
    episodioAberto = tela.episodio;
    telaAtual = tela.id;
    esconderTudo();
    mostrarStatus("");
    els.conversa.hidden = false;
    els.kicker.textContent = "Episódio " + tela.episodio;
    els.tituloEpisodio.textContent = tituloDoEpisodio(tela.episodio);
    els.texto.textContent = tela.texto;
    atualizarAvatar(telaFinal(tela));
    renderOpcoes(tela);
    renderMoeda(tela);
    renderFontes(tela.episodio);
    avisoRodape();
    els.btnVoltar.disabled = false;
    els.controles.hidden = false;
    anunciar(tela.texto);
    els.texto.focus();
  }

  function abrirTela(id, empilhar) {
    var tela = porId[id];
    if (!tela) {
      mostrarMenu("Não foi possível abrir esse passo. Escolha um episódio para continuar.");
      return;
    }
    if (empilhar && telaAtual) historico.push(telaAtual);
    renderTela(tela);
  }

  function abrirEpisodio(ep) {
    historico = [];
    abrirTela(dados.entradas[ep], false);
  }

  function montarMenu() {
    limpar(els.listaEpisodios);
    var montou = false;
    for (var i = 0; i < EPS.length; i++) {
      var ep = EPS[i];
      if (!entradaValida(ep)) continue;
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.href = "maltix.html?ep=" + ep;
      a.textContent = ep + " · " + tituloDoEpisodio(ep);
      li.appendChild(a);
      els.listaEpisodios.appendChild(li);
      montou = true;
    }
    return montou;
  }

  function mostrarMenu(mensagem) {
    if (!dados || !montarMenu()) {
      mostrarPreparacao();
      return;
    }
    modo = "menu";
    telaAtual = null;
    episodioAberto = null;
    historico = [];
    esconderTudo();
    els.menu.hidden = false;
    mostrarStatus(mensagem || "");
    avisoRodape();
    els.controles.hidden = false;
    els.btnVoltar.disabled = true;
    anunciar(mensagem || "Menu dos episódios");
  }

  function mostrarPreparacao() {
    if (pediuCalculadora()) {
      mostrarCalculadora();
      return;
    }
    modo = "preparacao";
    dados = dados && formatoMinimo(dados) ? dados : null;
    esconderTudo();
    els.preparacao.hidden = false;
    mostrarStatus("");
    avisoRodape();
    els.controles.hidden = false;
    els.btnVoltar.disabled = true;
    anunciar("A jornada está em preparação.");
  }

  function limparResultadoCalc() {
    els.calcPedido.hidden = true;
    els.resultadoCalc.hidden = true;
    els.resultadoTotais.hidden = false;
    els.resultadoTipo.textContent = "Resultado";
    els.resultadoValor.textContent = "";
    els.resultadoMsg.textContent = "";
    els.resultadoParcial.hidden = true;
    els.resultadoParcial.textContent = "";
    els.resultadoLink.hidden = true;
  }

  function limparCalculadora() {
    els.calcRenda.value = "";
    els.calcGastos.value = "";
    els.calcDividas.value = "";
    limparResultadoCalc();
    els.calcRenda.focus();
  }

  function mostrarResultadoCalc(resultado) {
    if (!resultado.ok && resultado.vazio) {
      els.resultadoCalc.hidden = true;
      els.resultadoTotais.hidden = true;
      els.resultadoTipo.textContent = "";
      els.resultadoValor.textContent = "";
      els.resultadoMsg.textContent = "";
      els.resultadoParcial.hidden = true;
      els.resultadoParcial.textContent = "";
      els.resultadoLink.hidden = true;
      els.calcPedido.hidden = false;
      els.calcPedido.textContent = resultado.erro;
      mostrarStatus("");
      anunciar(resultado.erro);
      return;
    }
    els.calcPedido.hidden = true;
    mostrarStatus("");
    els.resultadoCalc.hidden = false;
    if (!resultado.ok) {
      els.resultadoTotais.hidden = true;
      els.resultadoTipo.textContent = "";
      els.resultadoValor.textContent = "";
      els.resultadoMsg.textContent = resultado.erro;
      els.resultadoParcial.hidden = true;
      els.resultadoParcial.textContent = "";
      els.resultadoLink.hidden = true;
      anunciar(resultado.erro);
      return;
    }
    if (resultado.parcial) {
      els.resultadoTotais.hidden = true;
      els.resultadoTipo.textContent = "";
      els.resultadoValor.textContent = "";
      els.resultadoMsg.textContent = "";
      els.resultadoParcial.hidden = false;
      els.resultadoParcial.textContent = resultado.notaParcial;
      els.resultadoLink.hidden = true;
      anunciar(resultado.notaParcial);
      return;
    }
    els.resultadoTotais.hidden = false;
    if (resultado.tipo === "sobra") els.resultadoTipo.textContent = "Sobra:";
    else if (resultado.tipo === "falta") els.resultadoTipo.textContent = "Falta:";
    else els.resultadoTipo.textContent = "Saldo:";
    els.resultadoValor.textContent = resultado.valor;
    els.resultadoMsg.textContent = resultado.mensagem;
    els.resultadoParcial.hidden = true;
    els.resultadoParcial.textContent = "";
    els.resultadoLink.hidden = !resultado.linkEpisodio1;
    anunciar(resultado.titulo + " " + resultado.mensagem);
  }

  function calcularNaTela(evento) {
    if (evento) evento.preventDefault();
    if (!window.MaltixCalc) return;
    mostrarResultadoCalc(window.MaltixCalc.calcularFamilia({
      renda: els.calcRenda.value,
      gastos: els.calcGastos.value,
      dividas: els.calcDividas.value
    }));
  }

  function mostrarCalculadora() {
    modo = "calculadora";
    telaAtual = null;
    episodioAberto = null;
    esconderTudo();
    els.calculadora.hidden = false;
    mostrarStatus("");
    avisoRodape();
    els.controles.hidden = false;
    els.btnVoltar.disabled = false;
    anunciar("Calculadora da família");
    els.calcRenda.focus();
  }

  function voltar() {
    if (modo === "calculadora") {
      if (dados) {
        mostrarMenu();
      } else {
        mostrarPreparacao();
      }
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, "", "maltix.html");
      }
      return;
    }
    if (modo !== "conversa") return;
    if (historico.length) {
      var anterior = historico.pop();
      abrirTela(anterior, false);
      return;
    }
    mostrarMenu();
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", "maltix.html");
    }
  }

  function verEpisodios() {
    mostrarMenu();
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", "maltix.html");
    }
  }

  function iniciar() {
    if (dados.titulo) els.tituloJornada.textContent = dados.titulo;
    if (dados.subtitulo) els.subtitulo.textContent = dados.subtitulo;
    avisoRodape();
    if (pediuCalculadora()) {
      mostrarCalculadora();
      return;
    }
    var ep = codigoEpisodio();
    if (entradaValida(ep)) {
      abrirEpisodio(ep);
    } else {
      mostrarMenu();
    }
  }

  function carregar() {
    els.controles.hidden = false;
    fetch(JSON_URL)
      .then(function (resp) {
        if (!resp.ok) throw new Error("falha");
        return resp.json();
      })
      .then(function (json) {
        if (!formatoMinimo(json)) throw new Error("formato");
        dados = json;
        indexar();
        iniciar();
      })
      .catch(function () {
        mostrarPreparacao();
      });
  }

  els.btnVoltar.addEventListener("click", voltar);
  els.btnEpisodios.addEventListener("click", verEpisodios);
  els.btnOutroCaminho.addEventListener("click", verEpisodios);
  els.formCalc.addEventListener("submit", calcularNaTela);
  els.btnLimparCalc.addEventListener("click", limparCalculadora);

  carregar();
})();
