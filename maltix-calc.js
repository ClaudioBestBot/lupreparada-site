(function (root) {
  "use strict";

  var MSG_SOBRA = "Esse valor pode ir para o primeiro passo de negociação.";
  var MSG_FALTA = "Tudo bem, o primeiro passo é listar e priorizar. O Maltix te mostra como.";
  var MSG_ZERO = "Neste mês, a renda cobre os gastos e as parcelas informados.";
  var MSG_VAZIO = "Preencha o que você já souber. Os campos são opcionais.";
  var MSG_INVALIDO = "Confira os valores. Use só números, como 1500 ou 1.500,50.";

  function textoLimpo(valor) {
    if (valor == null) return "";
    return String(valor).trim();
  }

  function parseValor(texto) {
    var s = textoLimpo(texto);
    if (!s) return 0;
    s = s.replace(/\s/g, "").replace(/^R\$/i, "");
    if (!s) return 0;
    if (/[^0-9.,]/.test(s)) return null;
    if (s === "." || s === "," || s === ".," || s === ",.") return null;

    var temVirgula = s.indexOf(",") !== -1;
    var temPonto = s.indexOf(".") !== -1;
    if (temVirgula && temPonto) {
      if (s.lastIndexOf(",") < s.lastIndexOf(".")) return null;
      s = s.replace(/\./g, "").replace(",", ".");
    } else if (temVirgula) {
      if (s.split(",").length > 2) return null;
      s = s.replace(",", ".");
    } else if (temPonto) {
      var partes = s.split(".");
      if (partes.length > 2) {
        s = partes.join("");
      } else if (partes[1] && partes[1].length === 3 && partes[0].length > 0 && partes[0].length <= 3) {
        s = partes.join("");
      }
    }

    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    var n = Number(s);
    if (!isFinite(n) || n < 0) return null;
    return n;
  }

  function emCentavos(n) {
    return Math.round(n * 100);
  }

  function formatarReais(centavos) {
    var negativo = centavos < 0;
    var abs = Math.abs(centavos);
    var reais = Math.floor(abs / 100);
    var cents = abs % 100;
    var inteiro = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    var texto = "R$ " + inteiro + "," + (cents < 10 ? "0" : "") + cents;
    return negativo ? "-" + texto : texto;
  }

  function calcularFamilia(campos) {
    campos = campos || {};
    var rendaTxt = textoLimpo(campos.renda);
    var gastosTxt = textoLimpo(campos.gastos);
    var dividasTxt = textoLimpo(campos.dividas);
    if (!rendaTxt && !gastosTxt && !dividasTxt) {
      return { ok: false, vazio: true, erro: MSG_VAZIO };
    }

    var renda = parseValor(rendaTxt);
    var gastos = parseValor(gastosTxt);
    var dividas = parseValor(dividasTxt);
    if (renda === null || gastos === null || dividas === null) {
      return { ok: false, erro: MSG_INVALIDO };
    }

    var saldo = emCentavos(renda) - emCentavos(gastos) - emCentavos(dividas);
    if (saldo > 0) {
      return {
        ok: true,
        tipo: "sobra",
        centavos: saldo,
        valor: formatarReais(saldo),
        titulo: "Sobra de " + formatarReais(saldo) + " neste mês.",
        mensagem: MSG_SOBRA,
        linkEpisodio1: false
      };
    }
    if (saldo < 0) {
      return {
        ok: true,
        tipo: "falta",
        centavos: saldo,
        valor: formatarReais(-saldo),
        titulo: "Falta de " + formatarReais(-saldo) + " neste mês.",
        mensagem: MSG_FALTA,
        linkEpisodio1: true
      };
    }
    return {
      ok: true,
      tipo: "equilibrio",
      centavos: 0,
      valor: formatarReais(0),
      titulo: "Neste mês, entra e sai o mesmo valor.",
      mensagem: MSG_ZERO,
      linkEpisodio1: false
    };
  }

  var api = {
    parseValor: parseValor,
    calcularFamilia: calcularFamilia,
    formatarReais: formatarReais,
    MSG_SOBRA: MSG_SOBRA,
    MSG_FALTA: MSG_FALTA
  };

  root.MaltixCalc = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : global);
