(function (root) {
  "use strict";

  var MSG_SOBRA = "🐾 Pelos valores que você informou, existe uma sobra. Antes de assumir um novo compromisso, vamos lembrar das despesas eventuais e reservar uma margem para imprevistos?";
  var MSG_FALTA = "🐾 Encontrar uma diferença negativa pode assustar, mas agora temos um ponto de partida. Vamos organizar uma coisa de cada vez?";
  var MSG_ZERO = "🐾 Pelos valores informados, não sobra nem falta: não há folga nos gastos registrados. Vale reservar uma margem para imprevistos quando puder.";
  var MSG_PARCIAL = "Estimativa parcial. Faltam valores para saber quanto sobra ou falta.";
  var MSG_VAZIO = "Preencha os valores para calcular.";
  var MSG_INVALIDO = "Confira os valores. Use só números, como 1500 ou 1.500,50.";

  function textoLimpo(valor) {
    if (valor == null) return "";
    return String(valor).trim();
  }

  function parseValor(texto) {
    var s = textoLimpo(texto);
    if (!s) return null;
    s = s.replace(/\s/g, "").replace(/^R\$/i, "");
    if (!s) return null;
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
      return { ok: false, vazio: true, parcial: false, erro: MSG_VAZIO };
    }

    var renda = rendaTxt ? parseValor(rendaTxt) : null;
    var gastos = gastosTxt ? parseValor(gastosTxt) : null;
    var dividas = dividasTxt ? parseValor(dividasTxt) : null;
    if ((rendaTxt && renda === null) || (gastosTxt && gastos === null) || (dividasTxt && dividas === null)) {
      return { ok: false, vazio: false, parcial: false, erro: MSG_INVALIDO };
    }

    if (!rendaTxt || !gastosTxt || !dividasTxt) {
      return {
        ok: true,
        tipo: "parcial",
        parcial: true,
        centavos: null,
        valor: "",
        titulo: "Estimativa parcial",
        mensagem: "",
        notaParcial: MSG_PARCIAL,
        linkEpisodio1: false
      };
    }

    var saldo = emCentavos(renda) - emCentavos(gastos) - emCentavos(dividas);
    if (saldo > 0) {
      return {
        ok: true,
        tipo: "sobra",
        parcial: false,
        centavos: saldo,
        valor: formatarReais(saldo),
        titulo: "Sobra: " + formatarReais(saldo),
        mensagem: MSG_SOBRA,
        notaParcial: "",
        linkEpisodio1: false
      };
    }
    if (saldo < 0) {
      return {
        ok: true,
        tipo: "falta",
        parcial: false,
        centavos: saldo,
        valor: formatarReais(-saldo),
        titulo: "Falta: " + formatarReais(-saldo),
        mensagem: MSG_FALTA,
        notaParcial: "",
        linkEpisodio1: true
      };
    }
    return {
      ok: true,
      tipo: "equilibrio",
      parcial: false,
      centavos: 0,
      valor: formatarReais(0),
      titulo: "Saldo: " + formatarReais(0),
      mensagem: MSG_ZERO,
      notaParcial: "",
      linkEpisodio1: false
    };
  }

  var api = {
    parseValor: parseValor,
    calcularFamilia: calcularFamilia,
    formatarReais: formatarReais,
    MSG_SOBRA: MSG_SOBRA,
    MSG_FALTA: MSG_FALTA,
    MSG_ZERO: MSG_ZERO,
    MSG_PARCIAL: MSG_PARCIAL,
    MSG_VAZIO: MSG_VAZIO
  };

  root.MaltixCalc = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : global);
